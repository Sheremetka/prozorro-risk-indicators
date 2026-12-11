import json
from pathlib import Path

R = Path("/home/claude/prozorro-risk-indicators/docs")
K = json.load(open(R / "experiment/results.json"))
L = json.load(open(R / "experiment-lviv/results.json"))
NB = " "


def n(x, d=2):
    s = f"{x:.{d}f}".replace(".", ",")
    return s


def i(x):
    return f"{int(x):,}".replace(",", NB)


def pct(x, d=1):
    return n(100 * x, d)


def pv(p):
    return "< 0,001" if p < 0.001 else n(p, 3)


def lift_ci(d):
    if d["lift"] is None or d["lift"] != d["lift"] or d.get("lift_lo") is None:
        return "–"
    return f"{n(d['lift'])} [{n(d['lift_lo'])}; {n(d['lift_hi'])}]"


def tab(rows):
    return "\n".join("| " + " | ".join(r) + " |" for r in rows)


def e1(region):
    src = K if region == "kyiv" else L
    rows = [["Індикатор", "Засто­сов­ний", "Спрацю­вав", "% серед «пору­шення»", "% серед «без пору­шень»", "Lift [95% ДІ]", "p"]]
    for d in sorted(src["E1"], key=lambda d: -(d["lift"] if d["lift"] == d["lift"] and d["lift"] is not None else -1)):
        rows.append([d["name"], i(d["applicable"]), i(d["triggered"]), pct(d["rate_violation"]), pct(d["rate_clean"]), lift_ci(d), pv(d["p_value"])])
    return tab(rows)


def e2():
    rows = [["Варіант ранжування", "Київська обл. (n = 2 040)", "Львівська обл. (n = 1 168)"]]
    names = {"weighted": "Оцінка з вагами ДАСУ", "simple": "Оцінка з рівними вагами", "n_triggered": "Кількість спрацювань", "log_value": "Очікувана вартість (довідково)"}
    for k, nm in names.items():
        a, b = K["E2"]["усі"][k], L["E2"]["усі"][k]
        rows.append([nm, f"{n(a[0], 3)} [{n(a[1], 3)}; {n(a[2], 3)}]", f"{n(b[0], 3)} [{n(b[1], 3)}; {n(b[2], 3)}]"])
    return tab(rows)


def e3():
    rows = [["Показник", "Київська обл.", "Львівська обл."]]
    a, b = K["E3"]["timing"], L["E3"]["timing"]
    rows += [
        ["Закупівель з міткою, де є договір", i(a["with_contract"]), i(b["with_contract"])],
        ["Договір підписано після початку моніторингу", pct(a["share_signed_after"], 0) + "%", pct(b["share_signed_after"], 0) + "%"],
        ["Перша зміна до договору — після початку моніторингу", pct(a["first_change_after_monitoring_start"], 0) + "%", pct(b["first_change_after_monitoring_start"], 0) + "%"],
        ["Спрацювання «Зростання суми договору», де подія сталася після початку моніторингу", pct(a["contract_increase_event_after_mon_share"], 0) + "%", pct(b["contract_increase_event_after_mon_share"], 0) + "%"],
        ["Спрацювання «Пізнє підписання договору», де подія сталася після початку моніторингу", pct(a["late_contract_event_after_mon_share"], 0) + "%", pct(b["late_contract_event_after_mon_share"], 0) + "%"],
        ["Медіана: днів від підписання договору до початку моніторингу", i(a["median_days_mon_minus_signed"]), i(b["median_days_mon_minus_signed"])],
    ]
    return tab(rows)


def e3pre():
    rows = [["Індикатор", "Київська обл.: усі події", "Київська обл.: до моніторингу", "Львівська обл.: усі події", "Львівська обл.: до моніторингу"]]
    ka = {d["code"]: d for d in K["E3"]["indicators"]}
    la = {d["code"]: d for d in L["E3"]["indicators"]}
    for c, nm in [("contract_increase", "Зростання суми договору"), ("late_contract", "Пізнє підписання договору")]:
        f = lambda d: f"{n(d['lift'])} (p {'<' if d['p_value'] < 0.001 else '='} {'0,001' if d['p_value'] < 0.001 else n(d['p_value'], 3)})"
        rows.append([nm, f(ka[c]), f(ka[c + "_pre"]), f(la[c]), f(la[c + "_pre"])])
    return tab(rows)


def e4():
    a, b = K["E4"], L["E4"]
    rows = [["Показник", "Київська обл.", "Львівська обл."],
            ["Завершених відкритих торгів", i(a["n"]), i(b["n"])],
            ["З них узято на моніторинг", f"{i(a['monitored'])} ({pct(a['monitored'] / a['n'])}%)", f"{i(b['monitored'])} ({pct(b['monitored'] / b['n'])}%)"],
            ["AUC очікуваної вартості", f"{n(a['auc_log_value'][0], 3)} [{n(a['auc_log_value'][1], 3)}; {n(a['auc_log_value'][2], 3)}]", f"{n(b['auc_log_value'][0], 3)} [{n(b['auc_log_value'][1], 3)}; {n(b['auc_log_value'][2], 3)}]"],
            ["AUC композитної оцінки ризику", f"{n(a['auc_score'][0], 3)} [{n(a['auc_score'][1], 3)}; {n(a['auc_score'][2], 3)}]", f"{n(b['auc_score'][0], 3)} [{n(b['auc_score'][1], 3)}; {n(b['auc_score'][2], 3)}]"]]
    ka = {d["code"]: d for d in a["indicators"]}
    la = {d["code"]: d for d in b["indicators"]}
    for c in ["multiple_rejected", "all_rejected_but_winner", "cheaper_rejected", "single_bid"]:
        rows.append([f"Lift «{ka[c]['name']}» (на моніторингу / решта)", n(ka[c]["lift"]), n(la[c]["lift"])])
    return tab(rows)


def e5():
    rows = [["Модель", "Київська обл.", "Львівська обл."]]
    for k, nm in [("ваги ДАСУ (скор)", "Оцінка з вагами ДАСУ (без навчання)"), ("рівні ваги", "Рівні ваги (без навчання)"),
                  ("лише вартість", "Лише очікувана вартість"), ("індикатори", "Навчені ваги індикаторів"),
                  ("індикатори + застосовність + вартість + тип", "Індикатори + застосовність + вартість + тип процедури")]:
        a, b = K["E5"][k], L["E5"][k]
        rows.append([nm, f"{n(a['auc_mean'], 3)} ± {n(a['auc_sd'], 3)}", f"{n(b['auc_mean'], 3)} ± {n(b['auc_sd'], 3)}"])
    return tab(rows)


def e5coef():
    rows = [["Індикатор", "Вага ДАСУ", "Відношення шансів, Київська обл.", "Відношення шансів, Львівська обл."]]
    lb = {d["code"]: d for d in L["E5"]["coefficients"]}
    for d in sorted(K["E5"]["coefficients"], key=lambda d: -d["odds_ratio"]):
        rows.append([d["name"], n(d["dasu_weight"], 1), n(d["odds_ratio"]), n(lb[d["code"]]["odds_ratio"])])
    return tab(rows)


def e6(region):
    src = K if region == "kyiv" else L
    pk = src["E6"]["precision_at_k"]
    ks = ["50", "100", "200", "500", "1000"]
    rows = [["Стратегія відбору", "k = 50", "k = 100", "k = 200", "k = 500", "k = 1 000"]]
    order = [("випадковий вибір", "Випадковий вибір (базовий рівень)"), ("скор (ваги ДАСУ)", "Оцінка з вагами ДАСУ"),
             ("рівні ваги", "Оцінка з рівними вагами"), ("найбільша сума", "Найбільша очікувана вартість"),
             ("навчена модель (CV)", "Навчена модель (прогнози перехресної перевірки)")]
    for k, nm in order:
        rows.append([nm] + [pct(pk[k][x]) + "%" for x in ks])
    return tab(rows)


def summary():
    def auc(src):
        a = src["E2"]["усі"]["weighted"]; return f"{n(a[0], 3)} [{n(a[1], 3)}; {n(a[2], 3)}]"
    sk = {d["code"]: d for d in K["E1"]}["single_bid"]; sl = {d["code"]: d for d in L["E1"]}["single_bid"]
    rows = [["Показник", "Київська обл.", "Львівська обл."],
            ["Закупівель з висновком ДАСУ в експерименті", i(K["n_labeled"]), i(L["n_labeled"])],
            ["Частка порушень (точність випадкового вибору)", pct(K["n_violation"] / K["n_labeled"]) + "%", pct(L["n_violation"] / L["n_labeled"]) + "%"],
            ["AUC оцінки з вагами ДАСУ [95% ДІ]", auc(K), auc(L)],
            ["Lift «Один учасник» [95% ДІ]", lift_ci(sk), lift_ci(sl)],
            ["Відбір на моніторинг: AUC оцінки / вартості", f"{n(K['E4']['auc_score'][0])} / {n(K['E4']['auc_log_value'][0])}", f"{n(L['E4']['auc_score'][0])} / {n(L['E4']['auc_log_value'][0])}"],
            ["Навчена модель, AUC перехресної перевірки", n(K["E5"]["індикатори"]["auc_mean"], 3), n(L["E5"]["індикатори"]["auc_mean"], 3)],
            ["Точність серед перших 100: оцінка ДАСУ / навчена модель", f"{pct(K['E6']['precision_at_k']['скор (ваги ДАСУ)']['100'], 0)}% / {pct(K['E6']['precision_at_k']['навчена модель (CV)']['100'], 0)}%", f"{pct(L['E6']['precision_at_k']['скор (ваги ДАСУ)']['100'], 0)}% / {pct(L['E6']['precision_at_k']['навчена модель (CV)']['100'], 0)}%"]]
    return tab(rows)
