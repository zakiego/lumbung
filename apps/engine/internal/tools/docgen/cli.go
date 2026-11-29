package main

import (
	"bytes"
	"fmt"
	"io"
	"slices"
	"strings"

	"github.com/spf13/cobra"

	"github.com/zakiego/lumbung/apps/engine/internal/cli"
)

// cliReference renders the CLI reference from the command tree, so the page
// says exactly what `lumbung <command> --help` says.
func cliReference() []byte {
	root := cli.Root(cli.Options{Out: io.Discard, Err: io.Discard, Getenv: func(string) string { return "" }, ConfigPath: "unused"})
	var b bytes.Buffer
	b.WriteString(`---
title: CLI
description: Every lumbung command and flag, generated from the CLI's own help.
sidebar:
  order: 3
---

`)
	b.WriteString(banner)
	b.WriteString(root.Long + "\n\n")
	b.WriteString("Every command takes these flags:\n\n```text\n" + strings.TrimRight(root.PersistentFlags().FlagUsages(), "\n") + "\n```\n\n")
	var walk func(c *cobra.Command)
	walk = func(c *cobra.Command) {
		subs := c.Commands()
		if c == root {
			subs = firstCommands(subs)
		}
		for _, sub := range subs {
			if sub.Hidden || sub.Name() == "help" || sub.Name() == "completion" {
				continue
			}
			if sub.HasSubCommands() {
				fmt.Fprintf(&b, "## %s\n\n%s.\n\n", sub.CommandPath(), sub.Short)
				walk(sub)
				continue
			}
			// A command right under the root gets its own section, so it doesn't
			// read as part of the group above it.
			heading := "###"
			if c == root {
				heading = "##"
			}
			fmt.Fprintf(&b, "%s %s\n\n%s.\n\n", heading, sub.CommandPath(), sub.Short)
			if sub.Long != "" {
				b.WriteString(sub.Long + "\n\n")
			}
			fmt.Fprintf(&b, "```text\n%s\n```\n\n", sub.UseLine())
			if flags := strings.TrimRight(sub.LocalNonPersistentFlags().FlagUsages(), "\n"); flags != "" {
				b.WriteString("```text\n" + flags + "\n```\n\n")
			}
			if sub.Example != "" {
				b.WriteString("```sh\n" + strings.TrimRight(dedent(sub.Example), "\n") + "\n```\n\n")
			}
		}
	}
	walk(root)
	return b.Bytes()
}

// firstCommands puts the commands a newcomer runs first at the top, and keeps
// the rest in the order cobra gives them.
func firstCommands(cmds []*cobra.Command) []*cobra.Command {
	first := []string{"login", "query", "shell"}
	out := make([]*cobra.Command, 0, len(cmds))
	for _, name := range first {
		for _, c := range cmds {
			if c.Name() == name {
				out = append(out, c)
			}
		}
	}
	for _, c := range cmds {
		if !slices.Contains(first, c.Name()) {
			out = append(out, c)
		}
	}
	return out
}

func dedent(s string) string {
	lines := strings.Split(s, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimPrefix(l, "  ")
	}
	return strings.Join(lines, "\n")
}
