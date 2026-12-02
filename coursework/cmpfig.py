import json, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.rcParams.update({"font.family": "Liberation Serif", "font.size": 12})
R = "/home/claude/prozorro-risk-indicators/docs/"
k = {d["code"]: d for d in json.load(open(R + "experiment/results.json"))["E1"]}
l = {d["code"]: d for d in json.load(open(R + "experiment-lviv/results.json"))["E1"]}
codes = [c for c in k if c != "frequent_price_changes"]
codes.sort(key=lambda c: k[c]["lift"])
fig, ax = plt.subplots(figsize=(8, 5.2), dpi=250)
for j, (src, col, mk, lab, off) in enumerate([(k, "#257de0", "o", "Київська обл. (n = 2 040)", 0.16), (l, "#f47230", "s", "Львівська обл. (n = 1 168)", -0.16)]):
    for i, c in enumerate(codes):
        d = src[c]
        if d["lift"] is None or not np.isfinite(d["lift"]): continue
        ax.plot([d["lift_lo"], d["lift_hi"]], [i + off, i + off], color=col, lw=2, solid_capstyle="round")
        ax.plot(d["lift"], i + off, mk, color=col, ms=7, mec="white", mew=1.2, label=lab if i == 0 else None)
ax.axvline(1, color="#555", lw=1, ls="--")
ax.set_xscale("log"); ax.minorticks_off(); ax.set_xticks([0.2, 0.33, 0.5, 0.75, 1, 1.5, 2]); ax.set_xticklabels(["0,2", "0,33", "0,5", "0,75", "1", "1,5", "2"])
ax.set_yticks(range(len(codes))); ax.set_yticklabels([k[c]["name"] for c in codes])
ax.set_xlabel("Lift (логарифмічна шкала); лінії — 95% довірчий інтервал")
ax.grid(axis="x", color="#e5e5e5", lw=0.8); ax.set_axisbelow(True)
for s in ["top", "right"]: ax.spines[s].set_visible(False)
ax.legend(loc="upper left", frameon=False)
fig.tight_layout(); fig.savefig("fig/lift_regions.png", facecolor="white")
