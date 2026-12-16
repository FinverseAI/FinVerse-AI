"""Generate docs/database.md from apps/backend/prisma/schema.prisma.

The database chapter of the report must match the real schema, so it is
generated, not hand-written. Re-run after any schema change:

    python scripts/gen-db-docs.py

Reads only the schema file and writes only docs/database.md.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = ROOT / "apps" / "backend" / "prisma" / "schema.prisma"
OUT = ROOT / "docs" / "database.md"

# Which diagram each model belongs to. A model missing here fails the
# script, so a new table can't silently drop out of the docs.
DOMAINS: dict[str, list[str]] = {
    "Accounts, sign-in and profile": [
        "User", "Session", "Account", "Verification",
        "UserFinancialProfile", "OnboardingProgress",
        "ReadinessScoreHistory", "Device", "AppSyncIdempotencyKey",
    ],
    "Personal finance": [
        "User", "UserGoal", "UserGoalContribution", "GoalMilestoneEvent",
        "UserBill", "UserBillPayment", "UserTransaction",
        "CategorisationRule", "MonthlyPlanAllocation",
    ],
    "Payments and wallet": [
        "User", "IdempotencyKey", "PaymentOrder", "Payment", "WalletLedger",
        "Subscription", "SubscriptionPayment", "Refund", "Payout",
    ],
    "Market data, portfolio and AI": [
        "User", "UserHolding", "WatchlistItem", "MarketQuote",
        "MarketHistory", "MarketFinancials", "MarketValuation",
        "MarketNewsHub", "MarketMood", "RagDocument", "GuardrailCheck",
    ],
    "AI companion": [
        "User", "CompanionRun", "CompanionUpdate", "CompanionMessage",
        "CompanionMemory",
    ],
}

SCALARS = {"String", "Int", "BigInt", "Float", "Decimal", "Boolean",
           "DateTime", "Json", "Bytes", "Unsupported"}


def parse(text: str):
    models: dict[str, dict] = {}
    enums: dict[str, list[str]] = {}
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        m = re.match(r"^(model|enum)\s+(\w+)\s*\{", line)
        if not m:
            i += 1
            continue
        kind, name = m.groups()
        body = []
        i += 1
        while i < len(lines) and not lines[i].startswith("}"):
            body.append(lines[i])
            i += 1
        if kind == "enum":
            enums[name] = [b.strip() for b in body
                           if b.strip() and not b.strip().startswith("//")]
        else:
            models[name] = {"body": body}
        i += 1

    for name, model in models.items():
        fields, relations = [], []
        table = name
        uniques, indexes = [], []
        for raw in model["body"]:
            s = raw.strip()
            if not s or s.startswith("//"):
                continue
            if s.startswith("@@map"):
                table = re.search(r'"([^"]+)"', s).group(1)
                continue
            if s.startswith("@@unique"):
                uniques.append(re.search(r"\[([^\]]+)\]", s).group(1))
                continue
            if s.startswith("@@index"):
                indexes.append(re.search(r"\[([^\]]+)\]", s).group(1))
                continue
            if s.startswith("@@"):
                continue
            parts = s.split(None, 2)
            if len(parts) < 2:
                continue
            fname, ftype = parts[0], parts[1]
            attrs = parts[2] if len(parts) > 2 else ""
            attrs = attrs.split("//")[0]
            base = ftype.rstrip("?[]")
            if base in models:
                rel = re.search(
                    r"@relation\([^)]*fields:\s*\[([^\]]+)\][^)]*\)", attrs)
                if rel:
                    on_delete = re.search(r"onDelete:\s*(\w+)", attrs)
                    relations.append({
                        "field": fname, "target": base,
                        "fk": [f.strip() for f in rel.group(1).split(",")],
                        "optional": ftype.endswith("?"),
                        "on_delete": on_delete.group(1) if on_delete else "",
                    })
                continue
            fields.append({
                "name": fname,
                "type": ftype.rstrip("?"),
                "nullable": ftype.endswith("?"),
                "pk": "@id" in attrs,
                "unique": "@unique" in attrs,
            })
        model.update(table=table, fields=fields, relations=relations,
                     uniques=uniques, indexes=indexes)
    return models, enums


def mermaid_type(t: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "", t) or "value"


def er_diagram(models: dict, names: list[str]) -> str:
    out = ["```mermaid", "erDiagram"]
    keep = set(names)
    for name in names:
        model = models[name]
        fk_fields = {fk for r in model["relations"] for fk in r["fk"]}
        out.append(f"    {name} {{")
        for f in model["fields"]:
            # Keys only: a diagram of 35 tables with every column is
            # unreadable; the full columns are in the tables below.
            if not (f["pk"] or f["unique"] or f["name"] in fk_fields):
                continue
            keys = []
            if f["pk"]:
                keys.append("PK")
            if f["name"] in fk_fields:
                keys.append("FK")
            if f["unique"] and not f["pk"]:
                keys.append("UK")
            out.append(f"        {mermaid_type(f['type'])} {f['name']} "
                       f"{','.join(keys)}")
        out.append("    }")
    for name in names:
        for r in models[name]["relations"]:
            if r["target"] not in keep:
                continue
            child_unique = any(
                f["name"] in r["fk"] and f["unique"]
                for f in models[name]["fields"]) or \
                any(u.replace(" ", "") == ",".join(r["fk"])
                    for u in models[name]["uniques"])
            parent = "|o" if r["optional"] else "||"
            child = "o|" if child_unique else "o{"
            out.append(f'    {r["target"]} {parent}--{child} {name} : '
                       f'"{r["field"]}"')
    out.append("```")
    return "\n".join(out)


def main() -> None:
    text = SCHEMA.read_text(encoding="utf-8")
    models, enums = parse(text)
    listed = {n for names in DOMAINS.values() for n in names}
    missing = sorted(set(models) - listed)
    if missing:
        raise SystemExit(f"Add these models to DOMAINS: {missing}")

    rel_count = sum(len(m["relations"]) for m in models.values())
    cascade = sum(r["on_delete"] == "Cascade"
                  for m in models.values() for r in m["relations"])
    set_null = sum(r["on_delete"] == "SetNull"
                   for m in models.values() for r in m["relations"])
    doc = [
        "# FinVerse AI — Database design",
        "",
        "> Generated from `apps/backend/prisma/schema.prisma` by "
        "`scripts/gen-db-docs.py`. Do not edit by hand: change the schema "
        "and re-run the script.",
        "",
        f"The database is PostgreSQL (Neon) with the pgvector extension. "
        f"It has **{len(models)} tables**, **{len(enums)} enums** and "
        f"**{rel_count} foreign-key relationships**. Every table that holds "
        "a person's data links back to `User`, either directly through a "
        "`user_id` (or `userId`) column or through its parent row (a "
        "`Payment` through its `PaymentOrder`). "
        f"{cascade} of the {rel_count} relationships use `onDelete: Cascade`"
        f" and {set_null} use `SetNull`, so deleting an account removes "
        "that person's data with it. Market tables (quotes, history, "
        "news) are shared caches and belong to no user.",
        "",
        "Key ideas in the design:",
        "",
        "- **Money is stored in paise as integers** (`amount_minor`) in the "
        "payment and wallet tables, so no rounding error can creep in. "
        "User-entered amounts use `Decimal(12,2)`.",
        "- **The wallet balance is never stored.** It is always the sum of "
        "the signed rows in `wallet_ledger`, so it can't drift from its "
        "history.",
        "- **Writes are idempotent.** `IdempotencyKey`, "
        "`AppSyncIdempotencyKey` and unique keys such as "
        "`Payment.cf_payment_id` stop a retried request or webhook from "
        "applying twice.",
        "- **Phone sync uses tombstones.** A transaction deleted on the "
        "phone keeps its row with `deleted_at` set, so the delete can sync; "
        "the web hides those rows.",
        "",
        "Diagrams show key columns only (PK primary key, FK foreign key, "
        "UK unique). Full columns follow in the table reference.",
        "",
    ]
    for title, names in DOMAINS.items():
        doc += [f"## {title}", "", er_diagram(models, names), ""]

    doc += ["## Table reference", ""]
    for title, names in DOMAINS.items():
        for name in names:
            if name == "User" and title != "Accounts, sign-in and profile":
                continue
            m = models[name]
            doc += [f"### {name} (`{m['table']}`)", "",
                    "| Column | Type | Null | Key |",
                    "| --- | --- | --- | --- |"]
            fk_fields = {fk for r in m["relations"] for fk in r["fk"]}
            for f in m["fields"]:
                key = ", ".join(k for k, on in (
                    ("PK", f["pk"]), ("FK", f["name"] in fk_fields),
                    ("UK", f["unique"] and not f["pk"])) if on)
                doc.append(f"| `{f['name']}` | {f['type']} | "
                           f"{'yes' if f['nullable'] else 'no'} | {key} |")
            notes = []
            for r in m["relations"]:
                notes.append(f"`{', '.join(r['fk'])}` → `{r['target']}`"
                             + (f" (on delete {r['on_delete']})"
                                if r["on_delete"] else ""))
            for u in m["uniques"]:
                notes.append(f"unique ({u})")
            for ix in m["indexes"]:
                notes.append(f"index ({ix})")
            if notes:
                doc += ["", "Constraints: " + "; ".join(notes) + "."]
            doc.append("")

    doc += ["## Enums", ""]
    for name, values in enums.items():
        doc.append(f"- **{name}**: " + ", ".join(f"`{v}`" for v in values))
    doc.append("")
    OUT.write_text("\n".join(doc), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(models)} tables, "
          f"{len(enums)} enums, {rel_count} relationships")


if __name__ == "__main__":
    main()
