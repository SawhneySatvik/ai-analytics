#!/usr/bin/env python3
"""Count tokens in the local Claude Code and Codex logs without using agentmon.

This exists to check agentmon, so it shares no code with it: another language,
another way of reading the files, and its own notes on the formats. Compare the
output with `npx agentmon --json`. It prints totals only: no prompts, titles,
paths or project names.

    python3 scripts/independent-count.py [--until <epoch-ms>] [--json]

Compressed Codex sessions need Python 3.14 or the `zstd` command.
"""
import argparse
import collections
import glob
import json
import multiprocessing
import os
import re
import shutil
import subprocess
from datetime import datetime

FIELDS = ("input", "output", "cache_write", "cache_read")


def epoch_ms(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000 if stamp else 0


def claude_file(path):
    """message id -> (time, [(model, counts), ...]); the last line of an id is final."""
    found = {}
    with open(path, "rb") as handle:
        for line in handle:
            if b'"assistant"' not in line or b'"usage"' not in line:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if entry.get("type") != "assistant":
                continue
            message = entry["message"]
            usage = message.get("usage") or {}

            def row(u):
                return (
                    u.get("input_tokens") or 0,
                    u.get("output_tokens") or 0,
                    u.get("cache_creation_input_tokens") or 0,
                    u.get("cache_read_input_tokens") or 0,
                )

            top = row(usage)
            steps = [row(s) for s in usage.get("iterations") or [] if s.get("type") == "message"]
            if not any(top):
                # A carried-over copy: its totals are blanked, its steps are not.
                top = tuple(map(sum, zip(*steps))) or top
            rows = [(message.get("model"), top)]
            for step in usage.get("iterations") or []:
                # Only advisor steps are missing from the message's own totals.
                if step.get("type") == "advisor_message":
                    rows.append((step.get("model"), row(step)))
            found[message.get("id") or entry.get("uuid")] = (epoch_ms(entry.get("timestamp")), rows)
    return "claude", found


def read_codex(path):
    if not path.endswith(".zst"):
        with open(path, "rb") as handle:
            yield from handle
        return
    try:
        from compression import zstd
    except ImportError:
        if not shutil.which("zstd"):
            raise SystemExit("compressed sessions need Python 3.14 or the zstd command")
        run = subprocess.Popen(["zstd", "-dcq", path], stdout=subprocess.PIPE)
        yield from run.stdout
        run.wait()
        return
    with zstd.open(path, "rb") as handle:
        yield from handle


CODEX_WANTED = re.compile(
    rb'"type":"(token_usage_record|token_count|raw_response_completed|turn_context|thread_settings_applied)"'
)


def codex_row(u):
    cached = u.get("cached_input_tokens") or 0
    written = u.get("cache_write_input_tokens") or 0
    return ((u.get("input_tokens") or 0) - cached - written, u.get("output_tokens") or 0, written, cached)


def codex_file(path):
    """A response id appears once however it was logged. Files from before ids
    existed only hold running totals, so those are read as differences."""
    model, found, older, last_total = None, {}, [], None
    just_recorded = False
    for line in read_codex(path):
        if not CODEX_WANTED.search(line):
            continue
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        body = entry.get("payload") or {}
        when = epoch_ms(entry.get("timestamp"))
        kind = entry["type"] if entry["type"] != "event_msg" else body.get("type")
        if kind == "turn_context":
            model = body.get("model") or model
        elif kind == "thread_settings_applied":
            model = (body.get("thread_settings") or {}).get("model") or model
        elif kind == "token_usage_record":
            found[body["response_id"]] = (when, [[model, codex_row(body["usage"])]])
            just_recorded = True
        elif kind == "raw_response_completed" and body.get("token_usage"):
            reviewer = (body.get("guardian") or {}).get("model") or model
            found.setdefault(body["response_id"], (when, [[reviewer, codex_row(body["token_usage"])]]))
            just_recorded = True
        elif kind == "token_count" and (body.get("info") or {}).get("total_token_usage"):
            total = codex_row(body["info"]["total_token_usage"])
            if last_total is None:
                step = codex_row(body["info"].get("last_token_usage") or body["info"]["total_token_usage"])
            else:
                step = tuple(max(0, now - then) for now, then in zip(total, last_total))
            last_total = total
            if not just_recorded and any(step):
                older.append((when, [[model, step]]))
            just_recorded = False
    for index, item in enumerate(older):
        found[f"{os.path.basename(path)}#{index}"] = item
    known = next((rows[0][0] for _, rows in found.values() if rows[0][0]), None)
    for _, rows in found.values():
        rows[0][0] = rows[0][0] or known
    return "codex", found


def work(job):
    return job[0](job[1])


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--until", type=float, default=float("inf"))
    options.add_argument("--json", action="store_true")
    args = options.parse_args()

    claude = os.environ.get("CLAUDE_HOME") or os.path.expanduser("~/.claude")
    codex = os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex")
    jobs = [(claude_file, p) for p in glob.glob(f"{claude}/projects/**/*.jsonl", recursive=True)]
    rollouts = {}
    for folder in ("sessions", "archived_sessions"):
        for p in glob.glob(f"{codex}/{folder}/**/rollout-*.jsonl*", recursive=True):
            rollouts.setdefault(os.path.basename(p).replace(".zst", ""), p)
    jobs += [(codex_file, p) for p in rollouts.values()]
    jobs.sort(key=lambda j: -os.path.getsize(j[1]))

    merged = {"claude": {}, "codex": {}}
    with multiprocessing.Pool(max(1, min(8, (os.cpu_count() or 2) - 1))) as pool:
        for tool, found in pool.imap_unordered(work, jobs):
            for key, value in found.items():
                seen = merged[tool].get(key)
                if seen is None or sum(value[1][0][1]) > sum(seen[1][0][1]):
                    merged[tool][key] = value

    totals = collections.defaultdict(lambda: [0] * 5)
    for tool, found in merged.items():
        for when, rows in found.values():
            if when > args.until:
                continue
            for model, counts in rows:
                bucket = totals[(tool, model or "unknown")]
                bucket[0] += 1
                for i, n in enumerate(counts):
                    bucket[i + 1] += n

    table = [
        {"tool": tool, "model": model, "calls": row[0], **dict(zip(FIELDS, row[1:])), "total": sum(row[1:])}
        for (tool, model), row in sorted(totals.items(), key=lambda kv: -sum(kv[1][1:]))
    ]
    if args.json:
        print(json.dumps(table, indent=1))
        return
    for r in table:
        print(f"{r['tool']:7} {str(r['model']):28} {r['calls']:8,} calls {r['total']:18,} tokens")
    for tool in ("claude", "codex"):
        print(f"{tool:36} {'':14} {sum(r['total'] for r in table if r['tool'] == tool):18,} tokens")


if __name__ == "__main__":
    main()
