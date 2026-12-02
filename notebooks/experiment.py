"""ANU-17. Експеримент: наскільки ризик-індикатори узгоджуються з висновками моніторингу ДАСУ.

Вхід:  data/experiment/tenders.csv  (db/analysis/experiment_export.sql)
Вихід: docs/experiment/results.json, docs/experiment/*.png, друк таблиць

    python notebooks/experiment.py [шлях_до_csv]

Експерименти:
  E1  Кожен індикатор на тендерах з міткою: точність, повнота, lift, 95% ДІ, точний тест Фішера.
  E2  Композитний скор: ROC AUC (ваги ДАСУ, рівні ваги) з бутстреп-ДІ; окремо для відкритих торгів.
  E3  Часовий зсув: договірні індикатори «на момент початку моніторингу».
  E4  Відбір на моніторинг: чи вищий скор у тендерів, які ДАСУ взяла на перевірку (усі 156 тис.).
  E5  Ваги, навчені на даних: логістична регресія, повторна стратифікована 5-кратна крос-валідація.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.stats import fisher_exact
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, roc_curve
from sklearn.model_selection import RepeatedStratifiedKFold, cross_val_predict, StratifiedKFold

ROOT = Path(__file__).resolve().parents[1]
import argparse
_ap = argparse.ArgumentParser()
_ap.add_argument("csv", nargs="?", default=str(ROOT / "data/experiment/tenders.csv"))
_ap.add_argument("--region", default="Київська область", help="регіон замовника; 'all' — усі регіони разом")
_ap.add_argument("--out", default=None, help="тека для результатів (за замовчуванням docs/experiment або docs/experiment-<регіон>)")
ARGS = _ap.parse_args()
CSV = Path(ARGS.csv)
_SLUG = {"Київська область": "", "Львівська область": "-lviv", "all": "-all"}
OUT = Path(ARGS.out) if ARGS.out else ROOT / f"docs/experiment{_SLUG.get(ARGS.region, '-' + ARGS.region)}"
OUT.mkdir(parents=True, exist_ok=True)
RNG = np.random.default_rng(42)

IND = {
    "single_bid": ("Один учасник", 0.3),
    "low_discount": ("Мала знижка", 0.2),
    "short_period": ("Короткий строк подання", 0.2),
    "all_rejected_but_winner": ("Відхилено всіх, крім переможця", 0.5),
    "cheaper_rejected": ("Відхилено дешевшу пропозицію", 0.4),
    "multiple_rejected": ("Відхилено ≥2 пропозицій", 0.3),
    "frequent_winner": ("Постійний переможець", 0.3),
    "contract_increase": ("Зростання суми договору", 0.5),
    "frequent_price_changes": ("Часті зміни ціни", 0.3),
    "late_contract": ("Пізнє підписання договору", 0.5),
}
CODES = list(IND)

# ---- кольори (перевірено validate_palette.js: CVD і normal-vision PASS; контраст 2 кольорів <3:1 → прямі підписи + таблиця)
C = {"blue": "#2a78d6", "orange": "#eb6834", "aqua": "#1baf7a", "yellow": "#eda100",
     "ink": "#172033", "muted": "#5d6b80", "rule": "#cbd3de", "surface": "#ffffff"}
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": C["rule"], "axes.labelcolor": C["ink"],
    "xtick.color": C["muted"], "ytick.color": C["muted"], "axes.grid": True, "grid.color": "#e8ecf1",
    "grid.linewidth": 0.8, "axes.spines.top": False, "axes.spines.right": False, "figure.dpi": 150,
    "savefig.bbox": "tight", "axes.titleweight": "bold", "axes.titlesize": 11,
})


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (np.nan, np.nan)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (c - h, c + h)


def boot_auc(y: np.ndarray, s: np.ndarray, n: int = 2000) -> tuple[float, float, float]:
    auc = roc_auc_score(y, s)
    idx = np.arange(len(y))
    vals = []
    for _ in range(n):
        b = RNG.choice(idx, len(idx), replace=True)
        if y[b].min() == y[b].max():
            continue
        vals.append(roc_auc_score(y[b], s[b]))
    lo, hi = np.percentile(vals, [2.5, 97.5])
    return auc, lo, hi


def per_indicator(lab: pd.DataFrame, cols: list[str]) -> pd.DataFrame:
    rows = []
    base = lab["y"].mean()
    for c in cols:
        d = lab[lab[c].notna()]
        tp = int(((d[c] == 1) & (d.y == 1)).sum()); fp = int(((d[c] == 1) & (d.y == 0)).sum())
        fn = int(((d[c] == 0) & (d.y == 1)).sum()); tn = int(((d[c] == 0) & (d.y == 0)).sum())
        n_pos, n_neg = tp + fn, fp + tn
        rate_pos = tp / n_pos if n_pos else np.nan
        rate_neg = fp / n_neg if n_neg else np.nan
        lift = rate_pos / rate_neg if rate_neg else np.nan
        # 95% ДІ для lift (відношення часток) — метод Каца на лог-шкалі
        if tp and fp:
            se = np.sqrt(1 / tp - 1 / n_pos + 1 / fp - 1 / n_neg)
            lo, hi = np.exp(np.log(lift) - 1.96 * se), np.exp(np.log(lift) + 1.96 * se)
        else:
            lo = hi = np.nan
        prec = tp / (tp + fp) if tp + fp else np.nan
        plo, phi = wilson(tp, tp + fp)
        _, p = fisher_exact([[tp, fp], [fn, tn]]) if n_pos and n_neg else (np.nan, np.nan)
        rows.append(dict(code=c, name=IND.get(c, (c,))[0], applicable=len(d), triggered=tp + fp,
                         rate_violation=rate_pos, rate_clean=rate_neg, lift=lift, lift_lo=lo, lift_hi=hi,
                         precision=prec, precision_lo=plo, precision_hi=phi, recall=rate_pos,
                         base_rate=d.y.mean(), p_value=p))
    out = pd.DataFrame(rows)
    out["base_rate_all"] = base
    return out


def main() -> None:
    df = pd.read_csv(CSV, dtype={"buyer_edrpou": str}, parse_dates=["date_published", "first_mon", "first_signed", "first_change"])
    if "region" in df.columns and ARGS.region != "all":
        df = df[df["region"] == ARGS.region].copy()
    print("Регіон:", ARGS.region)
    for c in ["monitored", "violation", "by_indicator"]:
        df[c] = df[c].map({"t": True, "f": False})
    df["log_value"] = np.log10(df["expected_value"].clip(lower=1))
    lab = df[df["violation"].notna()].copy()
    lab["y"] = lab["violation"].astype(int)
    res: dict = {"region": ARGS.region, "n_tenders": len(df), "n_labeled": len(lab), "n_violation": int(lab.y.sum()), "n_clean": int((1 - lab.y).sum())}
    print(f"Тендерів {len(df)}, з міткою {len(lab)} (порушення {lab.y.sum()}, без {len(lab) - lab.y.sum()})")

    # ---------------- E1
    e1 = per_indicator(lab, CODES)
    e1_open = per_indicator(lab[lab.procedure == "aboveThreshold"], CODES)
    res["E1"] = e1.round(4).to_dict("records")
    res["E1_open"] = e1_open.round(4).to_dict("records")
    print("\nE1. Індикатори на тендерах з міткою")
    print(e1[["name", "applicable", "triggered", "rate_violation", "rate_clean", "lift", "lift_lo", "lift_hi", "precision", "p_value"]].round(3).to_string(index=False))

    # ---------------- E2
    e2 = {}
    for name, d in [("усі", lab), ("відкриті торги", lab[lab.procedure == "aboveThreshold"])]:
        y = d.y.values
        e2[name] = {
            "n": len(d),
            "weighted": boot_auc(y, d.score.values),
            "simple": boot_auc(y, d.score_simple.values),
            "n_triggered": boot_auc(y, d.n_triggered.values),
            "log_value": boot_auc(y, d.log_value.values),
        }
    res["E2"] = e2
    print("\nE2. AUC композитного скору (95% бутстреп-ДІ)")
    for k, v in e2.items():
        print(f"  {k} (n={v['n']}): " + ", ".join(f"{m}={v[m][0]:.3f} [{v[m][1]:.3f}; {v[m][2]:.3f}]" for m in v if m != "n"))

    # ---------------- E3: часовий зсув
    t = lab.copy()
    t["contract_increase_pre"] = np.where(t.contract_increase.isna(), np.nan,
                                          ((t.contract_increase == 1) & (t.first_change < t.first_mon)).astype(float))
    t["late_contract_pre"] = np.where(t.late_contract.isna(), np.nan,
                                      ((t.late_contract == 1) & (t.first_signed < t.first_mon)).astype(float))
    t["frequent_price_changes_pre"] = np.where(t.frequent_price_changes.isna(), np.nan,
                                               ((t.frequent_price_changes == 1) & (t.first_change < t.first_mon)).astype(float))
    has_contract = t.first_signed.notna()
    timing = {
        "with_contract": int(has_contract.sum()),
        "signed_after_monitoring_start": int((t.first_signed > t.first_mon).sum()),
        "share_signed_after": float((t.first_signed > t.first_mon)[has_contract].mean()),
        "first_change_after_monitoring_start": float((t.first_change > t.first_mon)[t.first_change.notna()].mean()),
        "median_days_mon_minus_signed": float((t.first_mon - t.first_signed).dt.days[has_contract].median()),
    }
    for c in ["contract_increase", "late_contract", "frequent_price_changes"]:
        trig = t[t[c] == 1]
        ev = trig.first_change if c != "late_contract" else trig.first_signed
        timing[f"{c}_triggered"] = len(trig)
        timing[f"{c}_event_after_mon_share"] = float((ev > trig.first_mon).mean()) if len(trig) else None
    e3 = per_indicator(t, ["contract_increase", "contract_increase_pre", "late_contract", "late_contract_pre",
                           "frequent_price_changes", "frequent_price_changes_pre"])
    res["E3"] = {"timing": timing, "indicators": e3.round(4).to_dict("records")}
    print("\nE3. Часовий зсув:", json.dumps(timing, ensure_ascii=False, indent=1))
    print(e3[["code", "applicable", "triggered", "rate_violation", "rate_clean", "lift", "p_value"]].round(3).to_string(index=False))

    # ---------------- E4: відбір на моніторинг (уся вибірка відкритих торгів, завершених)
    pool = df[(df.procedure == "aboveThreshold") & (df.status == "complete")].copy()
    ym = pool.monitored.astype(int).values
    e4 = {"n": len(pool), "monitored": int(ym.sum()),
          "auc_score": boot_auc(ym, pool.score.values, 500),
          "auc_log_value": boot_auc(ym, pool.log_value.values, 500)}
    sel_rows = []
    for c in CODES:
        d = pool[pool[c].notna()]
        if not len(d):
            continue
        a = d[d.monitored][c].mean(); b = d[~d.monitored][c].mean()
        sel_rows.append(dict(code=c, name=IND[c][0], rate_monitored=a, rate_not=b, lift=a / b if b else np.nan))
    e4["indicators"] = pd.DataFrame(sel_rows).round(4).to_dict("records")
    by_reason = pool[pool.monitored]
    e4["monitored_by_indicator_reason_share"] = float(by_reason.by_indicator.mean())
    res["E4"] = e4
    print(f"\nE4. Відбір на моніторинг: n={e4['n']}, на моніторингу {e4['monitored']}; AUC скору {e4['auc_score'][0]:.3f}, AUC вартості {e4['auc_log_value'][0]:.3f}")
    print(pd.DataFrame(sel_rows).round(3).to_string(index=False))

    # ---------------- E5: навчені ваги
    X_ind = lab[CODES].fillna(0).values
    X_app = lab[CODES].notna().astype(int).values
    proc_open = (lab.procedure == "aboveThreshold").astype(int).values[:, None]
    X_full = np.hstack([X_ind, X_app, lab[["log_value"]].values, proc_open])
    y = lab.y.values
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=10, random_state=42)
    lr = LogisticRegression(C=1.0, max_iter=2000)
    e5 = {}
    for name, X in [("індикатори", X_ind), ("індикатори + застосовність + вартість + тип", X_full), ("лише вартість", lab[["log_value"]].values)]:
        aucs = []
        for tr, te in cv.split(X, y):
            m = lr.fit(X[tr], y[tr]); aucs.append(roc_auc_score(y[te], m.predict_proba(X[te])[:, 1]))
        e5[name] = {"auc_mean": float(np.mean(aucs)), "auc_sd": float(np.std(aucs))}
    # рівні ваги / ваги ДАСУ в тих самих фолдах (без навчання)
    for name, s in [("ваги ДАСУ (скор)", lab.score.values), ("рівні ваги", lab.score_simple.values)]:
        aucs = [roc_auc_score(y[te], s[te]) for _, te in cv.split(X_ind, y)]
        e5[name] = {"auc_mean": float(np.mean(aucs)), "auc_sd": float(np.std(aucs))}
    fit = LogisticRegression(C=1.0, max_iter=2000).fit(X_ind, y)
    e5["coefficients"] = [{"code": c, "name": IND[c][0], "coef": float(b), "odds_ratio": float(np.exp(b)), "dasu_weight": IND[c][1]}
                          for c, b in zip(CODES, fit.coef_[0])]
    res["E5"] = e5
    print("\nE5. Крос-валідація (5×10), AUC:")
    for k, v in e5.items():
        if k != "coefficients":
            print(f"  {k}: {v['auc_mean']:.3f} ± {v['auc_sd']:.3f}")
    print(pd.DataFrame(e5["coefficients"]).round(3).to_string(index=False))

    # ---------------- E6: Precision@k і F1 проти базових стратегій
    yv = lab.y.values
    strategies = {
        "скор (ваги ДАСУ)": lab.score.values,
        "рівні ваги": lab.score_simple.values,
        "найбільша сума": lab.expected_value.fillna(0).values,
        "навчена модель (CV)": cross_val_predict(LogisticRegression(C=1.0, max_iter=2000), X_full, yv,
                                                  cv=StratifiedKFold(5, shuffle=True, random_state=42), method="predict_proba")[:, 1],
    }
    ks = [50, 100, 200, 500, 1000]
    p_at_k = {}
    for name, sc in strategies.items():
        # нічиї розбиваємо випадково, щоб великі групи однакових скорів не давали штучного порядку
        order = np.lexsort((RNG.random(len(sc)), -sc))
        p_at_k[name] = {k: float(yv[order[:k]].mean()) for k in ks}
    p_at_k["випадковий вибір"] = {k: float(yv.mean()) for k in ks}
    f1 = {}
    for c in CODES:
        d = lab[lab[c].notna()]
        tp = ((d[c] == 1) & (d.y == 1)).sum(); fp = ((d[c] == 1) & (d.y == 0)).sum(); fn = ((d[c] == 0) & (d.y == 1)).sum()
        prec = tp / (tp + fp) if tp + fp else 0; rec = tp / (tp + fn) if tp + fn else 0
        f1[c] = float(2 * prec * rec / (prec + rec)) if prec + rec else 0.0
    res["E6"] = {"precision_at_k": p_at_k, "f1": f1, "f1_always_violation": float(2 * yv.mean() / (1 + yv.mean()))}
    print("\nE6. Precision@k:")
    print(pd.DataFrame(p_at_k).T.round(3).to_string())
    print("F1:", {k: round(v, 3) for k, v in f1.items()}, "| F1 «завжди порушення»:", round(res["E6"]["f1_always_violation"], 3))

    # ---------------- Рисунки
    # Рис. 1: lift з 95% ДІ
    d = e1.dropna(subset=["lift"]).sort_values("lift")
    fig, ax = plt.subplots(figsize=(7.2, 4.2))
    ypos = np.arange(len(d))
    sig = d.p_value < 0.05
    ax.hlines(ypos, d.lift_lo, d.lift_hi, color=C["muted"], lw=2)
    ax.scatter(d.lift, ypos, s=46, color=np.where(sig, C["orange"], C["blue"]), zorder=3, edgecolor="white", linewidth=1.5)
    ax.axvline(1, color=C["ink"], lw=1, ls="--")
    ax.set_yticks(ypos, d.name)
    ax.set_xscale("log")
    ax.set_xticks([0.25, 0.5, 1, 2, 4, 8], ["0,25", "0,5", "1", "2", "4", "8"])
    ax.set_xlabel("Lift: частка спрацювань серед тендерів з порушенням / без порушень (лог. шкала)")
    ax.set_title("Рис. 1. Чи частіше індикатор спрацьовує там, де ДАСУ виявила порушення", loc="left")
    # значення — окремою колонкою праворуч, щоб не перетинати лінію lift = 1
    ax.set_xlim(0.25, 24)
    for yy, (_, r) in zip(ypos, d.iterrows()):
        ax.text(26, yy, f"{r.lift:.2f}".replace(".", ",") + (" *" if r.p_value < 0.05 else ""),
                va="center", fontsize=9, color=C["ink"], clip_on=False)
    ax.text(0, -0.16, "Точка — оцінка, лінія — 95% довірчий інтервал. * — p < 0,05 (точний тест Фішера); помаранчеві точки — статистично значущі.",
            transform=ax.transAxes, fontsize=8, color=C["muted"])
    fig.savefig(OUT / "fig1_lift.png"); plt.close(fig)

    # Рис. 2: ROC-криві (крос-валідаційні прогнози для навченої моделі)
    oof = cross_val_predict(LogisticRegression(C=1.0, max_iter=2000), X_full, y,
                            cv=StratifiedKFold(5, shuffle=True, random_state=42), method="predict_proba")[:, 1]
    curves = [("Скор з вагами ДАСУ", lab.score.values, C["orange"], "-"),
              ("Рівні ваги", lab.score_simple.values, C["yellow"], "--"),
              ("Навчена модель (крос-валідація)", oof, C["blue"], "-"),
              ("Лише очікувана вартість", lab.log_value.values, C["aqua"], ":")]
    fig, ax = plt.subplots(figsize=(5.6, 5.2))
    ax.plot([0, 1], [0, 1], color=C["rule"], lw=1)
    for label, s, col, ls in curves:
        fpr, tpr, _ = roc_curve(y, s)
        auc = roc_auc_score(y, s)
        ax.plot(fpr, tpr, color=col, lw=2, ls=ls, label=f"{label}: AUC {auc:.3f}".replace(".", ","))
    ax.set_xlabel("Частка тендерів без порушень, позначених як ризикові")
    ax.set_ylabel("Частка тендерів з порушеннями, позначених як ризикові")
    ax.set_title("Рис. 2. ROC-криві на тендерах з висновком ДАСУ", loc="left")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.14), frameon=False, fontsize=8.5, ncol=1)
    ax.set_aspect("equal")
    fig.savefig(OUT / "fig2_roc.png"); plt.close(fig)

    # Рис. 3: відбір на моніторинг — lift спрацювань (на моніторингу / ні)
    d4 = pd.DataFrame(sel_rows).sort_values("lift")
    fig, ax = plt.subplots(figsize=(7.2, 4.0))
    ax.barh(d4.name, d4.lift, color=C["blue"], height=0.6)
    ax.axvline(1, color=C["ink"], lw=1, ls="--")
    for i, v in enumerate(d4.lift):
        ax.text(max(v, 1) + 0.08, i, f"{v:.2f}".replace(".", ","), va="center", fontsize=9, color=C["ink"])
    ax.set_xlabel("Частка спрацювань: тендери на моніторингу / решта завершених відкритих торгів")
    ax.set_title("Рис. 3. Які ознаки мають тендери, що їх ДАСУ обрала для моніторингу", loc="left")
    ax.grid(axis="y", visible=False)
    fig.savefig(OUT / "fig3_selection.png"); plt.close(fig)

    def conv(o):
        if isinstance(o, (np.floating, np.integer)):
            return o.item()
        if isinstance(o, tuple):
            return list(o)
        return str(o)
    (OUT / "results.json").write_text(json.dumps(res, ensure_ascii=False, indent=1, default=conv), encoding="utf-8")
    print("\nЗбережено:", OUT)


if __name__ == "__main__":
    main()
