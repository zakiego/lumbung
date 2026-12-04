package engine

import (
	"context"
	"errors"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/ncruces/go-sqlite3"

	"github.com/zakiego/lumbung/apps/engine/internal/apierr"
	"github.com/zakiego/lumbung/apps/engine/internal/sqlitex"
	"github.com/zakiego/lumbung/apps/engine/internal/sqlsplit"
	"github.com/zakiego/lumbung/apps/engine/internal/value"
)

// Access is what the caller may do on a branch.
type Access int

const (
	// Read runs on a read-only connection: SQLite itself refuses writes.
	Read Access = iota + 1
	// Write runs on the branch's writer connection.
	Write
)

// Statement is one SQL statement with its parameters. Args binds positional
// parameters (?, ?NNN) in order; Named binds :name, @name and $name, keyed
// with or without the prefix. A statement uses one style or the other.
type Statement struct {
	SQL   string                 `json:"sql"`
	Args  []value.Value          `json:"args,omitempty"`
	Named map[string]value.Value `json:"named,omitempty"`
}

// Column describes a result column.
type Column struct {
	Name     string `json:"name"`
	DeclType string `json:"decltype"` // declared type, empty for expressions
}

// Result is the outcome of one statement.
type Result struct {
	Columns         []Column        `json:"columns"`
	Rows            [][]value.Value `json:"rows"`
	RowsAffected    int64           `json:"rows_affected"`
	LastInsertRowID int64           `json:"last_insert_rowid"`
	// Truncated is set by QueryCapped when rows were left out to stay under
	// its caps. The REST API never truncates; it fails with result_too_large.
	Truncated bool `json:"-"`
}

// Target names a branch. An empty Branch means the database's default.
type Target struct {
	// Workspace is the id of the workspace the database is in. A database
	// of another workspace is not found.
	Workspace string
	Database  string
	Branch    string
}

// Query runs one statement in its own transaction.
func (e *Engine) Query(ctx context.Context, t Target, access Access, stmt Statement) (*Result, error) {
	res, err := e.run(ctx, t, access, []Statement{stmt})
	if err != nil {
		return nil, err
	}
	return res[0], nil
}

// QueryCapped runs one read-only statement and keeps at most maxRows rows
// and about maxBytes of values (each also bounded by the engine's own caps),
// marking the result Truncated instead of failing. It is for callers that
// show a preview, such as MCP, where a model's context is the limit.
func (e *Engine) QueryCapped(ctx context.Context, t Target, stmt Statement, maxRows int, maxBytes int64) (*Result, error) {
	budget := &resultBudget{rows: min(maxRows, e.cfg.MaxResultRows), bytes: min(maxBytes, e.cfg.MaxResultBytes), truncate: true}
	var res *Result
	err := e.session(ctx, t, Read, e.cfg.StatementTimeout, func(conn *sqlitex.Conn, _ target) error {
		out, err := runAllWith(conn, []Statement{stmt}, budget)
		if err == nil {
			res = out[0]
		}
		return err
	})
	return res, err
}

// Batch runs statements in order in one transaction: all of them take
// effect or none do.
func (e *Engine) Batch(ctx context.Context, t Target, access Access, stmts []Statement) ([]*Result, error) {
	return e.BatchWith(ctx, t, access, stmts, BatchOptions{})
}

// BatchOptions change how a batch runs.
type BatchOptions struct {
	// Migration turns foreign key enforcement off for the batch and checks
	// every foreign key once before committing. Rebuilding a table (create
	// a new one, copy, drop the old, rename), which schema tools generate
	// for column changes, would otherwise fire ON DELETE actions on the
	// drop and delete child rows. Needs write access.
	Migration bool
}

// BatchWith is Batch with options.
func (e *Engine) BatchWith(ctx context.Context, t Target, access Access, stmts []Statement, opts BatchOptions) ([]*Result, error) {
	if len(stmts) == 0 {
		return nil, apierr.New(apierr.EmptyStatement, "the batch has no statements")
	}
	if !opts.Migration {
		return e.run(ctx, t, access, stmts)
	}
	if access != Write {
		return nil, apierr.New(apierr.ReadOnly, "a migration needs write access")
	}
	var results []*Result
	err := e.sessionWith(ctx, t, access, e.cfg.StatementTimeout, migrationHooks(), func(conn *sqlitex.Conn, _ target) error {
		var err error
		results, err = e.runAll(conn, stmts)
		return err
	})
	return results, err
}

// sessionHooks run engine SQL around a session's transaction.
type sessionHooks struct {
	beforeBegin  func(*sqlitex.Conn) error
	beforeCommit func(*sqlitex.Conn) error
}

func (e *Engine) run(ctx context.Context, t Target, access Access, stmts []Statement) ([]*Result, error) {
	var results []*Result
	err := e.session(ctx, t, access, e.cfg.StatementTimeout, func(conn *sqlitex.Conn, _ target) error {
		var err error
		results, err = e.runAll(conn, stmts)
		return err
	})
	return results, err
}

// session runs f on a connection to the target inside one transaction:
// a read-only connection and BEGIN for Read, the writer and BEGIN IMMEDIATE
// with the size caps applied for Write. It commits when f succeeds and rolls
// back otherwise, and maps errors to API errors.
func (e *Engine) session(ctx context.Context, t Target, access Access, timeout time.Duration, f func(*sqlitex.Conn, target) error) error {
	return e.sessionWith(ctx, t, access, timeout, sessionHooks{}, f)
}

func (e *Engine) sessionWith(ctx context.Context, t Target, access Access, timeout time.Duration, hooks sessionHooks, f func(*sqlitex.Conn, target) error) error {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	tx, err := e.begin(ctx, t, access, hooks)
	if err != nil {
		return err
	}
	defer tx.release()
	for {
		err := tx.guard(func() error { return f(tx.conn, tx.tg) })
		if err == nil {
			break
		}
		// Out of room in its grant, but the limits leave more: start over
		// with a bigger one. Nothing of the first try is kept, so f runs
		// again from the beginning.
		retry := errors.Is(err, sqlite3.FULL) && !tx.conn.Broken() && tx.grow(tx.grant.next())
		tx.rollback()
		if !retry {
			return e.sqlErr(err, tx.grant)
		}
		if err := tx.guard(func() error { tx.beforeRetry(); return tx.open() }); err != nil {
			return e.sqlErr(err, tx.grant)
		}
	}
	if err := tx.guard(tx.commit); err != nil {
		return e.sqlErr(err, tx.grant)
	}
	return nil
}

func mapAcquire(err error) error {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return apierr.New(apierr.Busy, "timed out waiting for a connection")
	}
	if errors.Is(err, errPoolClosed) {
		return apierr.New(apierr.Busy, "branch is closing, retry")
	}
	// Opening a connection isn't user SQL: a failure here (a missing or
	// unreadable file) is the engine's problem, not a denied statement.
	return apierr.New(apierr.Internal, "can't open the branch").WithDetail(err.Error())
}

// sqlErr maps an error from running statements. A full database is the
// branch limit unless the instance quota or the workspace's own limit set
// the tighter cap.
func (e *Engine) sqlErr(err error, g sizeGrant) error {
	var pe *sqlitex.PanicError
	if errors.As(err, &pe) {
		// Logged with its stack by Tx.guard; the caller only learns it failed.
		return apierr.New(apierr.Internal, "internal error")
	}
	ae := apierr.FromSQLite(err)
	if ae.Code == apierr.BranchSizeLimit {
		switch g.capBy {
		case capWorkspace:
			return apierr.New(apierr.WorkspaceQuotaExceeded, "the workspace's limit on its databases' size is reached").WithDetail(ae.Detail)
		case capInstance:
			return apierr.New(apierr.InstanceQuotaExceeded, "instance size quota reached").WithDetail(ae.Detail)
		}
	}
	return ae
}

// What set a write's size cap, when it wasn't the branch limit.
const (
	capInstance  = "instance"
	capWorkspace = "workspace"
)

// sizeGrant is the disk room a write transaction reserved: the pages its
// branch may grow by past base, its page count when the transaction began.
type sizeGrant struct {
	bytes    int64  // reserved: twice the pages the cap allows past base
	ws       string // the workspace the room was reserved in
	wsLimit  int64  // the workspace's own limit on database bytes, 0 for none
	capBy    string // capInstance or capWorkspace when one of them set the cap, not the branch limit
	base     int64  // pages when the transaction began
	limit    int64  // the cap in pages (max_page_count)
	pageSize int64
	row      int64 // pages for the largest row: the largest value plus a writeSlice
}

// A write transaction is first granted room for the largest row, or a
// firstGrantShare of the room the limits leave when that is less, and never
// less than writeSlice. Most writes then never need more, and the grants of
// many writers at once shrink as the free room does instead of taking all
// of it.
const (
	writeSlice      = 1 << 20
	firstGrantShare = 64
)

// next is how many pages past base a grant that ran out asks for: twice
// what it had, and at least room for the largest row, so a statement that
// writes one big value runs at most twice.
func (g sizeGrant) next() int64 {
	return max(2*(g.limit-g.base), g.row)
}

// applySizeLimit caps how far the writer's file may grow with
// max_page_count, and reserves that room in the instance quota and the
// workspace's own limit (wsLimit, 0 for none) until finishWrite, so
// concurrent writers on different branches can't each spend the same free
// space.
//
// The room is granted a part at a time, not all the room the limits leave: reserving the whole branch limit for every writer let a
// handful of writers hold the instance's free space, and every other write
// that grew its file failed with the quota far from reached. A transaction
// that runs out of its grant asks for more (sizeGrant.next) while the limits
// allow it: a session rolls back and runs again (sessionWith), and an interactive
// transaction runs the statement again when SQLite undid only that statement
// (Tx.Exec). SQLite ends the whole transaction instead when a one-row
// statement fills the branch, so an interactive transaction keeps room for
// the largest row under its cap before each statement (Tx.topUp).
//
// New pages land in the WAL before the database file, so each page granted
// reserves twice its size. The cap is never below the current page count: a
// full branch, or one on a full instance, still runs deletes and writes that
// reuse free pages.
func (e *Engine) applySizeLimit(conn *sqlitex.Conn, ws string, wsLimit int64) (sizeGrant, error) {
	pageSize, err := trustedInt(conn, "PRAGMA page_size")
	if err != nil {
		return sizeGrant{}, apierr.FromSQLite(err)
	}
	pages, err := trustedInt(conn, "PRAGMA page_count")
	if err != nil {
		return sizeGrant{}, apierr.FromSQLite(err)
	}
	g := sizeGrant{
		ws: ws, wsLimit: wsLimit, base: pages, limit: pages, pageSize: pageSize,
		row: (e.cfg.MaxValueBytes + writeSlice) / pageSize,
	}
	e.usageMu.Lock()
	room, _ := e.roomLocked(&g)
	e.growLocked(&g, min(max(room/firstGrantShare, writeSlice/pageSize), g.row))
	e.usageMu.Unlock()

	// Guarded here, not only by the caller, so a panic can't skip giving
	// back the reservation just taken.
	if err := conn.Guard(func() error { return setMaxPages(conn, g.limit) }); err != nil {
		e.finishWrite("", "", "", g)
		return sizeGrant{}, apierr.FromSQLite(err)
	}
	return g, nil
}

// growLocked raises g's cap to want pages past its base, or as far as the
// branch limit and the room the quotas leave allow, and reserves the
// difference. It reports whether the cap rose, and records in g.capBy what
// would stop it. The caller holds usageMu.
func (e *Engine) growLocked(g *sizeGrant, want int64) bool {
	roomPages, by := e.roomLocked(g)
	branchPages := e.cfg.MaxBranchBytes / g.pageSize
	g.capBy = ""
	if g.base+roomPages < branchPages {
		g.capBy = by
	}
	limit := max(min(branchPages, g.base+roomPages, g.base+want), g.base)
	if limit <= g.limit {
		return false
	}
	bytes := (limit - g.base) * g.pageSize * 2
	e.reserved += bytes - g.bytes
	e.wsReserved[g.ws] += bytes - g.bytes
	g.limit, g.bytes = limit, bytes
	return true
}

// roomLocked is how many pages past its base g's branch may grow by under
// the instance quota and the workspace's own limit, and which of the two
// leaves less. The room g already holds counts as free: it is its own. The
// caller holds usageMu.
func (e *Engine) roomLocked(g *sizeGrant) (pages int64, by string) {
	free, by := e.cfg.MaxInstanceBytes-e.total-(e.reserved-g.bytes), capInstance
	if g.wsLimit > 0 {
		if wsFree := g.wsLimit - e.wsTotal[g.ws] - (e.wsReserved[g.ws] - g.bytes); wsFree < free {
			free, by = wsFree, capWorkspace
		}
	}
	if free <= 0 {
		return 0, by
	}
	return free / (2 * g.pageSize), by
}

func setMaxPages(conn *sqlitex.Conn, pages int64) error {
	_, err := trustedInt(conn, "PRAGMA max_page_count = "+strconv.FormatInt(max(pages, 1), 10))
	return err
}

// finishWrite releases a write's reservation and records the branch's new
// size. An empty branchID only releases.
func (e *Engine) finishWrite(ws, branchID, path string, g sizeGrant) {
	e.usageMu.Lock()
	e.reserved -= g.bytes
	if e.wsReserved[g.ws] -= g.bytes; e.wsReserved[g.ws] <= 0 {
		delete(e.wsReserved, g.ws)
	}
	e.usageMu.Unlock()
	if branchID != "" {
		e.recordSize(ws, branchID, fileBytes(path))
	}
}

// truncateWAL checkpoints and truncates the WAL once it passes a quarter of
// the branch limit (at most 1 MiB), so the log can't sit on disk at the size
// of the largest transaction. A checkpoint blocked by readers just waits for
// the next write.
func (e *Engine) truncateWAL(conn *sqlitex.Conn, path string) {
	threshold := min(e.cfg.MaxBranchBytes/4, 1<<20)
	fi, err := os.Stat(path + "-wal")
	if err != nil || fi.Size() <= threshold {
		return
	}
	_ = conn.ExecTrusted("PRAGMA wal_checkpoint(TRUNCATE)")
}

func trustedInt(conn *sqlitex.Conn, sql string) (int64, error) {
	stmt, err := conn.PrepareTrusted(sql)
	if err != nil {
		return 0, err
	}
	defer stmt.Close()
	var n int64
	if stmt.Step() {
		n = stmt.ColumnInt64(0)
	}
	return n, stmt.Err()
}

// runAll runs statements, counting result rows and bytes against the caps
// across the whole request.
func (e *Engine) runAll(conn *sqlitex.Conn, stmts []Statement) ([]*Result, error) {
	return runAllWith(conn, stmts, &resultBudget{rows: e.cfg.MaxResultRows, bytes: e.cfg.MaxResultBytes})
}

func runAllWith(conn *sqlitex.Conn, stmts []Statement, budget *resultBudget) ([]*Result, error) {
	out := make([]*Result, 0, len(stmts))
	for i := range stmts {
		res, err := runOne(conn, stmts[i], budget)
		if err != nil {
			return nil, err
		}
		out = append(out, res)
	}
	return out, nil
}

type resultBudget struct {
	rows     int   // per statement
	bytes    int64 // per request
	used     int64
	truncate bool // stop at the cap and mark the result, instead of failing
}

func runOne(conn *sqlitex.Conn, st Statement, budget *resultBudget) (*Result, error) {
	stmt, tail, err := conn.Prepare(st.SQL)
	if err != nil {
		return nil, err
	}
	if stmt == nil {
		return nil, apierr.New(apierr.EmptyStatement, "the SQL holds no statement")
	}
	defer stmt.Close()
	if err := checkTail(conn, tail); err != nil {
		return nil, err
	}
	if err := bind(stmt, st); err != nil {
		return nil, err
	}

	// The session reset the last-insert rowid when it began, so a statement
	// never reports one left on the pooled connection by an earlier request.
	// It isn't reset between statements: last_insert_rowid() in SQL sees the
	// session's last insert, as in SQLite. The result reports a rowid only
	// when this statement set one.
	before := conn.TotalChanges()
	rowidBefore := conn.LastInsertRowID()

	n := stmt.ColumnCount()
	res := &Result{Columns: make([]Column, n), Rows: [][]value.Value{}}
	for i := 0; i < n; i++ {
		res.Columns[i] = Column{Name: stmt.ColumnName(i), DeclType: stmt.ColumnDeclType(i)}
	}
	for stmt.Step() {
		if len(res.Rows) >= budget.rows {
			if budget.truncate {
				res.Truncated = true
				break
			}
			return nil, apierr.Newf(apierr.ResultTooLarge, "the statement returns more than %d rows", budget.rows)
		}
		row := make([]value.Value, n)
		var size int64
		for i := 0; i < n; i++ {
			v, sz := column(stmt, i)
			row[i] = v
			size += sz
		}
		if budget.used+size > budget.bytes {
			if budget.truncate {
				res.Truncated = true
				break
			}
			return nil, apierr.Newf(apierr.ResultTooLarge, "the result is larger than %d bytes", budget.bytes)
		}
		budget.used += size
		res.Rows = append(res.Rows, row)
	}
	if err := stmt.Err(); err != nil {
		return nil, err
	}
	// changes() keeps the count of the last INSERT, UPDATE or DELETE, so
	// only read it when this statement changed rows (total_changes moved).
	// It excludes rows changed by triggers, which is the documented meaning.
	changed := conn.TotalChanges() > before
	if changed {
		res.RowsAffected = conn.Changes()
	}
	if rowid := conn.LastInsertRowID(); rowid != rowidBefore || changed && rowid != 0 && insertsRows(st.SQL) {
		res.LastInsertRowID = rowid
	}
	return res, nil
}

// insertsRows reports whether a statement starts with INSERT or REPLACE. It
// settles the one case the rowid comparison can't: an insert that reuses the
// rowid the session's previous insert got (after deleting that row).
func insertsRows(sql string) bool {
	start := strings.ToUpper(sqlsplit.StripComments(sql))
	return strings.HasPrefix(start, "INSERT") || strings.HasPrefix(start, "REPLACE")
}

// checkTail refuses SQL text with a second statement after the first.
// Whitespace and comments after it are fine.
func checkTail(conn *sqlitex.Conn, tail string) error {
	if strings.TrimSpace(tail) == "" {
		return nil
	}
	next, _, err := conn.Prepare(tail)
	if next != nil {
		next.Close()
		return apierr.New(apierr.MultipleStatements, "send one statement per query, or use batch")
	}
	if err != nil {
		// The rest doesn't parse; still more than one statement was sent.
		return apierr.New(apierr.MultipleStatements, "send one statement per query, or use batch")
	}
	return nil
}

func bind(stmt *sqlite3.Stmt, st Statement) error {
	count := stmt.BindCount()
	if len(st.Args) > 0 && len(st.Named) > 0 {
		return apierr.New(apierr.InvalidParams, "use args or named, not both")
	}
	if len(st.Named) == 0 {
		if len(st.Args) != count {
			return apierr.Newf(apierr.InvalidParams, "the statement has %d parameters, got %d args", count, len(st.Args))
		}
		for i, v := range st.Args {
			if err := bindValue(stmt, i+1, v); err != nil {
				return err
			}
		}
		return nil
	}
	used := 0
	for i := 1; i <= count; i++ {
		name := stmt.BindName(i)
		if name == "" {
			return apierr.Newf(apierr.InvalidParams, "parameter %d is positional; use args", i)
		}
		v, ok := st.Named[name]
		if !ok {
			v, ok = st.Named[name[1:]]
		}
		if !ok {
			return apierr.Newf(apierr.InvalidParams, "missing a value for %s", name)
		}
		used++
		if err := bindValue(stmt, i, v); err != nil {
			return err
		}
	}
	if used != len(st.Named) {
		return apierr.Newf(apierr.InvalidParams, "got %d named values, the statement uses %d", len(st.Named), used)
	}
	return nil
}

func bindValue(stmt *sqlite3.Stmt, i int, v value.Value) error {
	var err error
	switch v.Kind {
	case value.Null:
		err = stmt.BindNull(i)
	case value.Integer:
		err = stmt.BindInt64(i, v.Int)
	case value.Float:
		err = stmt.BindFloat(i, v.Float)
	case value.Text:
		err = stmt.BindText(i, v.Text)
	case value.Blob:
		err = stmt.BindBlob(i, v.Blob)
	default:
		return apierr.Newf(apierr.InvalidParams, "parameter %d has no type", i)
	}
	return err
}

// column reads one value and the bytes it counts toward the result cap: an
// estimate of its JSON size, and never less than the memory a Value takes,
// so a wide result of NULLs can't build a huge response cheaply.
func column(stmt *sqlite3.Stmt, i int) (value.Value, int64) {
	const minCost = 48
	switch stmt.ColumnType(i) {
	case sqlite3.INTEGER:
		return value.IntValue(stmt.ColumnInt64(i)), minCost
	case sqlite3.FLOAT:
		return value.FloatValue(stmt.ColumnFloat(i)), minCost
	case sqlite3.TEXT:
		s := stmt.ColumnText(i)
		return value.TextValue(s), minCost + int64(len(s))*2 // escaping can double it
	case sqlite3.BLOB:
		b := stmt.ColumnBlob(i, nil)
		return value.BlobValue(b), minCost + int64(len(b))*2 // base64, plus the raw bytes held
	}
	return value.NullValue(), minCost
}
