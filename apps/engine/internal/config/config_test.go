package config

import (
	"testing"
	"time"
)

func TestDefaults(t *testing.T) {
	c := Defaults()
	if c.StatementTimeout != 30*time.Second || c.MaxBranchBytes != 1<<30 || c.ReadersPerBranch != 4 {
		t.Fatalf("defaults: %+v", c)
	}
	seen := map[string]bool{}
	for _, s := range Settings {
		if seen[s.Env] {
			t.Errorf("%s listed twice", s.Env)
		}
		seen[s.Env] = true
		if s.Doc == "" || (s.Default == "" && s.Kind != KindString) {
			t.Errorf("%s needs a doc, and a default unless it's an optional string", s.Env)
		}
	}
}

func TestLoadOverrides(t *testing.T) {
	env := map[string]string{"LUMBUNG_STATEMENT_TIMEOUT": "2s", "LUMBUNG_MAX_BRANCH_BYTES": "5MB", "LUMBUNG_MAX_RESULT_ROWS": " 7 "}
	c, err := Load(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if c.StatementTimeout != 2*time.Second || c.MaxBranchBytes != 5_000_000 || c.MaxResultRows != 7 {
		t.Fatalf("overrides: %+v", c)
	}
}

func TestLoadRejects(t *testing.T) {
	for k, v := range map[string]string{
		"LUMBUNG_STATEMENT_TIMEOUT": "-1s",
		"LUMBUNG_MAX_BRANCH_BYTES":  "lots",
		"LUMBUNG_MAX_RESULT_ROWS":   "0",
		"LUMBUNG_MAX_VALUE_BYTES":   "2GiB",
		"LUMBUNG_CONN_MAX_MEMORY":   "1MiB",
	} {
		if _, err := Load(func(key string) string {
			if key == k {
				return v
			}
			return ""
		}); err == nil {
			t.Errorf("%s=%s accepted", k, v)
		}
	}
}

func TestParseBytes(t *testing.T) {
	for in, want := range map[string]int64{"1": 1, "512KiB": 512 << 10, "64MiB": 64 << 20, "10GiB": 10 << 30, "3MB": 3e6, "7B": 7} {
		if got, err := ParseBytes(in); err != nil || got != want {
			t.Errorf("%s: got %d %v, want %d", in, got, err, want)
		}
	}
}

// TestSections pins the configuration reference's grouping: every setting is
// in exactly one section, each section has a title and rows, and flattening
// the sections gives the documentation order.
func TestSections(t *testing.T) {
	want := []string{
		"LUMBUNG_DATA_DIR",
		"LUMBUNG_ADDR",
		"LUMBUNG_STATEMENT_TIMEOUT",
		"LUMBUNG_BUSY_TIMEOUT",
		"LUMBUNG_MAX_RESULT_ROWS",
		"LUMBUNG_MAX_RESULT_BYTES",
		"LUMBUNG_MAX_REQUEST_BYTES",
		"LUMBUNG_MAX_PARAMS",
		"LUMBUNG_MAX_VALUE_BYTES",
		"LUMBUNG_MAX_SQL_BYTES",
		"LUMBUNG_MAX_BRANCH_BYTES",
		"LUMBUNG_MAX_INSTANCE_BYTES",
		"LUMBUNG_MIN_FREE_DISK",
		"LUMBUNG_MAX_DATABASES",
		"LUMBUNG_MAX_BRANCHES",
		"LUMBUNG_TRASH_RETENTION",
		"LUMBUNG_MAX_IMPORT_BYTES",
		"LUMBUNG_IMPORT_TIMEOUT",
		"LUMBUNG_SERVICE_TOKEN",
		"LUMBUNG_RATE_LIMIT",
		"LUMBUNG_RATE_BURST",
		"LUMBUNG_AUTH_FAILURES_PER_MINUTE",
		"LUMBUNG_CLIENT_IP_HEADER",
		"LUMBUNG_TRUSTED_PROXIES",
		"LUMBUNG_SLOW_QUERY",
		"LUMBUNG_STATS_RETENTION",
		"LUMBUNG_AUDIT_MAX_ROWS",
		"LUMBUNG_READERS_PER_BRANCH",
		"LUMBUNG_MAX_OPEN_BRANCHES",
		"LUMBUNG_IDLE_CONN_TIMEOUT",
		"LUMBUNG_CONN_MAX_MEMORY",
		"LUMBUNG_LIBSQL_STREAM_IDLE_TIMEOUT",
		"LUMBUNG_LIBSQL_TX_TIMEOUT",
		"LUMBUNG_LIBSQL_MAX_STREAMS",
		"LUMBUNG_LIBSQL_MAX_STREAMS_PER_TOKEN",
		"LUMBUNG_MAX_BUCKETS",
		"LUMBUNG_MAX_OBJECT_BYTES",
		"LUMBUNG_MAX_BUCKET_BYTES",
		"LUMBUNG_MAX_OBJECT_STORAGE_BYTES",
		"LUMBUNG_MULTIPART_EXPIRY",
		"LUMBUNG_PRESIGN_MAX_EXPIRY",
		"LUMBUNG_PUBLIC_RATE_LIMIT",
		"LUMBUNG_OBJECT_GC_DELAY",
		"LUMBUNG_MAX_WORKSPACES",
		"LUMBUNG_MAX_TOKENS_PER_WORKSPACE",
		"LUMBUNG_WORKSPACE_MAX_DATABASES",
		"LUMBUNG_WORKSPACE_MAX_BUCKETS",
		"LUMBUNG_WORKSPACE_MAX_DATABASE_BYTES",
		"LUMBUNG_WORKSPACE_MAX_OBJECT_BYTES",
	}
	in := map[string]string{}
	var flat []string
	for _, sec := range Sections {
		if sec.Title == "" {
			t.Error("a section has no title")
		}
		if len(sec.Settings) == 0 {
			t.Errorf("section %q has no settings", sec.Title)
		}
		for _, s := range sec.Settings {
			if prev, ok := in[s.Env]; ok {
				t.Errorf("%s is in %q and %q", s.Env, prev, sec.Title)
			}
			in[s.Env] = sec.Title
			flat = append(flat, s.Env)
		}
	}
	if len(flat) != len(want) || len(Settings) != len(want) {
		t.Fatalf("sections hold %d settings and Settings %d, want %d", len(flat), len(Settings), len(want))
	}
	for i, name := range want {
		if flat[i] != name || Settings[i].Env != name {
			t.Errorf("position %d: sections have %s, Settings %s, want %s", i, flat[i], Settings[i].Env, name)
		}
	}
}
