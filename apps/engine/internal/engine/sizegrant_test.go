package engine

import (
	"fmt"
	"sync"
	"testing"

	"github.com/zakiego/lumbung/apps/engine/internal/apierr"
	"github.com/zakiego/lumbung/apps/engine/internal/config"
)

// Small writes that grow their branch file, many at once on different
// branches, far under the instance quota: none may fail. Interactive write
// transactions held open on other branches keep their room reserved the
// whole time, so the writers always overlap them. Reserving the whole
// branch limit for each writer let three of them hold all of this quota.
func TestConcurrentGrowingWritesFarUnderQuota(t *testing.T) {
	e := newEngine(t, func(c *config.Config) {
		c.MaxBranchBytes = 256 << 20
		c.MaxInstanceBytes = 1 << 30
		c.MaxDatabases = 100
	})
	const held, writers, rounds = 8, 50, 3
	for i := range held {
		name := fmt.Sprintf("held%d", i)
		mustCreate(t, e, name)
		mustQuery(t, e, name, Write, "CREATE TABLE g (k TEXT PRIMARY KEY, v BLOB)")
	}
	for i := range writers {
		mustCreate(t, e, fmt.Sprintf("w%d", i))
	}
	var txs []*Tx
	for i := range held {
		tx, err := e.BeginTx(bg, Target{Workspace: ws(e), Database: fmt.Sprintf("held%d", i)}, Write, TxOptions{})
		if err != nil {
			t.Fatalf("begin held%d: %v", i, err)
		}
		txs = append(txs, tx)
	}

	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := range writers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			tg := Target{Workspace: ws(e), Database: fmt.Sprintf("w%d", i)}
			for r := range rounds {
				// A new key each round, so every write grows the file.
				batch := []Statement{
					stmt("CREATE TABLE IF NOT EXISTS g (k TEXT PRIMARY KEY, v BLOB)"),
					stmt("INSERT OR REPLACE INTO g VALUES (?, randomblob(20000))", fmt.Sprintf("k%d", r)),
				}
				if _, err := e.Batch(bg, tg, Write, batch); err != nil {
					t.Errorf("w%d round %d: %v", i, r, err)
					return
				}
			}
		}()
	}
	close(start)
	wg.Wait()

	for i, tx := range txs {
		if _, err := tx.Exec(bg, stmt("INSERT INTO g VALUES ('k', randomblob(20000))"), e.NewBudget()); err != nil {
			t.Errorf("held%d: %v", i, err)
		}
		if err := tx.Commit(bg); err != nil {
			t.Errorf("held%d commit: %v", i, err)
		}
	}
	e.usageMu.Lock()
	reserved, wsReserved := e.reserved, len(e.wsReserved)
	e.usageMu.Unlock()
	if reserved != 0 || wsReserved != 0 {
		t.Fatalf("room still reserved after every write finished: %d bytes, %d workspaces", reserved, wsReserved)
	}
}

// A transaction that needs more room than its first grant still gets it,
// in one statement or across an interactive transaction, and a write past
// the real instance, workspace or branch limit still fails.
func TestWritesGrowTheirGrantUpToTheQuota(t *testing.T) {
	const quota = 64 << 20
	mib := func(n int) Statement {
		return stmt(fmt.Sprintf("INSERT INTO t SELECT randomblob(1048576) FROM generate_series(1, %d)", n))
	}
	setup := func(t *testing.T, e *Engine, tg Target) {
		t.Helper()
		// Six MiB in one statement: more than the first grant.
		for _, s := range []Statement{stmt("CREATE TABLE t(x)"), mib(6)} {
			if _, err := e.Query(bg, tg, Write, s); err != nil {
				t.Fatalf("%s: %v", s.SQL, err)
			}
		}
	}

	check := func(t *testing.T, e *Engine, tg Target, code string, used func() int64) {
		t.Helper()
		setup(t, e, tg)
		_, err := e.Query(bg, tg, Write, mib(40))
		wantCode(t, err, code, "a write past the quota")
		_, err = e.Batch(bg, tg, Write, []Statement{stmt("INSERT INTO t VALUES (1)"), mib(40)})
		wantCode(t, err, code, "a batch past the quota")

		tx, err := e.BeginTx(bg, tg, Write, TxOptions{})
		if err != nil {
			t.Fatal(err)
		}
		// One row of 3 MiB, past the first grant: SQLite ends the
		// transaction if it fills the cap, so the room for it is there
		// before it runs.
		if _, err := tx.Exec(bg, stmt("INSERT INTO t VALUES (randomblob(3145728))"), e.NewBudget()); err != nil {
			t.Fatalf("a 3 MiB row in an interactive transaction: %v", err)
		}
		// 8 MiB over many rows: past the room kept for a row, so it fills
		// the cap, is undone alone and runs again with more.
		if _, err := tx.Exec(bg, mib(8), e.NewBudget()); err != nil {
			t.Fatalf("8 MiB in an interactive transaction: %v", err)
		}
		_, err = tx.Exec(bg, mib(40), e.NewBudget())
		wantCode(t, err, code, "an interactive write past the quota")
		if tx.Done() {
			t.Fatal("a statement past the quota ended the interactive transaction")
		}
		if err := tx.Commit(bg); err != nil {
			t.Fatal(err)
		}
		r, err := e.Query(bg, tg, Read, stmt("SELECT count(*) FROM t"))
		if err != nil {
			t.Fatal(err)
		}
		if n := scalar(t, r).Int; n != 15 {
			t.Fatalf("%d rows; want 15", n)
		}
		if got := used(); got > quota {
			t.Fatalf("grew to %d bytes past the %d byte quota", got, quota)
		}
		e.usageMu.Lock()
		reserved := e.reserved
		e.usageMu.Unlock()
		if reserved != 0 {
			t.Fatalf("%d bytes still reserved", reserved)
		}
	}

	t.Run("instance", func(t *testing.T) {
		e := newEngine(t, func(c *config.Config) {
			c.MaxBranchBytes = 256 << 20
			c.MaxValueBytes = 4 << 20
			c.MaxInstanceBytes = quota
		})
		mustCreate(t, e, "a")
		check(t, e, Target{Workspace: ws(e), Database: "a"}, apierr.InstanceQuotaExceeded, e.TotalBytes)
	})
	t.Run("workspace", func(t *testing.T) {
		e := newEngine(t, func(c *config.Config) { c.MaxBranchBytes = 256 << 20; c.MaxValueBytes = 4 << 20 })
		limit := int64(quota)
		w, err := e.CreateWorkspace(bg, "tight", NewWorkspaceLimits{MaxDatabaseBytes: &limit})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := e.CreateDatabase(bg, w.ID, "a"); err != nil {
			t.Fatal(err)
		}
		check(t, e, Target{Workspace: w.ID, Database: "a"}, apierr.WorkspaceQuotaExceeded, func() int64 { return e.WorkspaceBytes(w.ID) })
	})
	t.Run("branch", func(t *testing.T) {
		e := newEngine(t, func(c *config.Config) { c.MaxBranchBytes = 12 << 20 })
		mustCreate(t, e, "a")
		tg := Target{Workspace: ws(e), Database: "a"}
		setup(t, e, tg)
		_, err := e.Query(bg, tg, Write, mib(8))
		wantCode(t, err, apierr.BranchSizeLimit, "a write past the branch limit")
	})
}

// A write that ran out of its grant runs again, which takes the
// connection's memory twice. Under a tight memory ceiling, rows just past
// the first grant still all go in: the cached pages are freed before the
// second try, and the connection is closed after it, not pooled.
func TestRegrownWritesUnderTightMemory(t *testing.T) {
	e := newEngine(t, func(c *config.Config) {
		c.ConnMaxMemory = 8 << 20
		c.MaxInstanceBytes = 64 << 20 // first grants stay at writeSlice
	})
	mustCreate(t, e, "big")
	mustQuery(t, e, "big", Write, "CREATE TABLE events(id INTEGER PRIMARY KEY, done INTEGER, payload TEXT)")
	for i := range 16 {
		if _, err := query(e, "big", Write, "INSERT INTO events(done, payload) VALUES (?, replace(hex(zeroblob(524288)), '0', 'x'))", i%2); err != nil {
			t.Fatalf("row %d: %v", i, err)
		}
	}
}
