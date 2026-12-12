#!/usr/bin/env python3
"""Probe da biblioteca footballcharts (Football Charts API).

Uso:
    python scripts/fc-probe.py
    python scripts/fc-probe.py --league premier --season 2025 --fixtures

Sem FOOTBALLCHARTS_API_KEY: 25 requests/dia por IP, sem xG e sem closing odds.
Com key (free): 200/dia, ainda sem xG/odds (só plano pago).
"""
import argparse
import sys
import traceback


def show(label, df):
    print(f"\n=== {label} ===")
    if df is None:
        print("  (None)")
        return
    print(f"  shape={df.shape}")
    print(f"  index={list(df.index.names)}")
    print(f"  columns={list(df.columns)}")
    if len(df):
        print("  head(2):")
        print(df.head(2).to_string())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--league", default="ENG-Premier League")
    ap.add_argument("--season", default="2025")
    ap.add_argument("--fixtures", action="store_true", help="também lê read_fixtures()")
    ap.add_argument("--projection", action="store_true", help="também lê read_projection()")
    args = ap.parse_args()

    try:
        import footballcharts
        from footballcharts import FootballCharts
    except Exception:
        print("FALHA: footballcharts não importável", file=sys.stderr)
        traceback.print_exc()
        return 2

    print(f"footballcharts {getattr(footballcharts, '__version__', '?')}")

    fc = FootballCharts(leagues=args.league, seasons=args.season)
    print(f"FootballCharts(leagues={args.league!r}, seasons={args.season!r}) ok")

    for name, fn in [
        ("read_league_table()", fc.read_league_table),
        ("read_schedule()", fc.read_schedule),
    ]:
        try:
            show(name, fn())
        except Exception as exc:
            print(f"\n=== {name} ===\n  ERRO {type(exc).__name__}: {exc}")

    if args.fixtures:
        try:
            show("read_fixtures()", fc.read_fixtures())
        except Exception as exc:
            print(f"\n=== read_fixtures() ===\n  ERRO {type(exc).__name__}: {exc}")

    if args.projection:
        try:
            show("read_projection()", fc.read_projection())
        except Exception as exc:
            print(f"\n=== read_projection() ===\n  ERRO {type(exc).__name__}: {exc}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
