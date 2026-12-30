(() => {
  const db = window.hcClient,
    dash = document.querySelector("#dashboard"),
    host = dash?.querySelector(".reading");
  if (!db || !host) return;
  const E = (t, s) => {
    const x = document.createElement(t);
    if (s !== undefined) x.textContent = s;
    return x;
  };
  const rpc = async (n, a = {}) => {
    const r = await db.rpc(n, a);
    if (r.error) throw r.error;
    return r.data;
  };
  const panel = E("section"),
    dialog = E("dialog"),
    status = E("p"),
    body = E("div");
  panel.className = "hc-service hc-meals";
  let group = host.querySelector(".hc-services");
  if (!group) {
    group = document.createElement("div");
    group.className = "hc-services";
    document.getElementById("dashboard-message").after(group);
  }
  group.append(panel);
  panel.innerHTML =
    '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3v6q3 5 6 0V3 M7 3v18 M19 21V3q-6 5-4 11h4"/></svg><h3>Mess & meals</h3><p>Tomorrow’s menu and daily reservations</p>';
  panel.hidden = true;
  dialog.className = "hc-v7-meal-workspace";
  dialog.setAttribute("aria-label", "Tomorrow’s Meals");
  dialog.style.cssText =
    "position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;box-sizing:border-box;overflow:auto;padding:clamp(12px,3vw,32px);border:0;border-radius:0;background:var(--surface,#fff);color:var(--text,#172033)";
  dialog.classList.add("hc-sheet");
  document.body.append(dialog);

  const role = () =>
      document.querySelector("#dashboard-title")?.textContent || "",
    active = () =>
      dash.classList.contains("active") &&
      /^(Master|Admin|Principal|Matter|Warden|Student|Parent) Dashboard/i.test(
        role(),
      ),
    staff = () => /^(Master|Admin|Principal|Matter|Warden)/i.test(role());
  const defaults = ["breakfast", "lunch", "tea", "dinner"],
    standard = ["Breakfast", "Lunch", "Evening tea", "Dinner"];
  let keys, names;
  let selected = "",
    seq = 0;
  const btn = (s, f) => {
    const b = E("button", s);
    b.type = "button";
    b.className = "secondary";
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f();
      } catch (e) {
        status.textContent = e.message || String(e);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  const tomorrow = () =>
    new Date(Date.now() + 19800000 + 86400000).toISOString().slice(0, 10);
  function checks(parent, allowed, chosen) {
    const inputs = [];
    keys.forEach((k, i) => {
      if (!allowed.includes(k)) return;
      const l = E("label"),
        c = E("input");
      c.type = "checkbox";
      c.value = k;
      c.checked = chosen.includes(k);
      l.className = "meal15";
      l.append(c, document.createTextNode(" " + names[i]));
      parent.append(l);
      inputs.push(c);
    });
    return () => inputs.filter((c) => c.checked).map((c) => c.value);
  }
  panel.append(
    btn("Meals & reports", async () => {
      selected = tomorrow();
      dialog.showModal();
      await load();
    }),
  );
  const top16 = document.createElement("div");
  top16.className = "top16";
  dialog.append(top16);
  top16.append(
    E("h2", "Tomorrow’s Meals"),
    btn("Close", () => dialog.close()),
    btn("Refresh", () => load()),
  );
  dialog.append(status, body);
  async function load() {
    const g = ++seq;
    body.replaceChildren();
    status.textContent = "Loading…";
    if (!active() || !dialog.open) return;
    const days = await rpc("hc_v7_meal_days_list");
    if (g !== seq || !dialog.open || !active()) return;
    status.textContent = "";
    const sel = E("select");
    for (const d of [
      ...new Set([tomorrow(), ...days.map((x) => x.meal_date)]),
    ]) {
      const o = E("option", d);
      o.value = d;
      sel.append(o);
    }
    sel.value = selected || tomorrow();
    sel.onchange = () => {
      selected = sel.value;
      load().catch((e) => (status.textContent = e.message));
    };
    body.className = "meals15";
    sel.setAttribute("aria-label", "Choose a day");
    body.append(E("label", "Choose a day"), sel);

    if (
      /^Parent/i.test(
        document.querySelector("#dashboard-title")?.textContent || "",
      )
    ) {
      const history = E("details");
      history.className = "hc13-box";
      history.append(
        E("summary", "Family meal history · last 30 scheduled days"),
      );
      history.ontoggle = async () => {
        if (!history.open || history.children.length > 1) return;
        try {
          const rows = await rpc("hc13_meals");
          if (g !== seq) return;
          for (const x of rows)
            history.append(
              E(
                "p",
                x.day +
                  " · " +
                  x.student +
                  " · " +
                  (x.meals === null
                    ? "No response"
                    : x.meals.join(", ") || "No meals selected"),
              ),
            );
          if (!rows.length)
            history.append(E("p", "No family meal history yet."));
          history.append(
            E("small", "Bookings only. Consumption is not recorded."),
          );
        } catch (e) {
          status.textContent = e.message;
        }
      };
      body.append(history);
    }
    const day = days.find((x) => x.meal_date === sel.value);
    const extras = (day?.available || []).filter((k) => !defaults.includes(k));
    keys = sel.value === tomorrow() ? [...defaults] : [...defaults, ...extras];
    names = sel.value === tomorrow() ? [...standard] : [...standard, ...extras];
    if (staff() && sel.value === tomorrow() && !day?.closed) {
      const config = E("details");
      config.className = "hc13-box";
      config.open = !day;
      config.append(E("summary", "Tomorrow’s menu & deadline"));
      const fixed = E("div");
      fixed.className = "fixed16";
      standard.forEach((name) => fixed.append(E("strong", name)));
      config.append(fixed);
      const deadline = E("input");
      deadline.type = "datetime-local";
      deadline.required = true;
      deadline.setAttribute("aria-label", "Deadline (India time)");
      if (day)
        deadline.value = new Date(Date.parse(day.deadline) + 19800000)
          .toISOString()
          .slice(0, 16);
      config.append(
        E("label", "Deadline (India time)"),
        deadline,
        btn("Save menu", async () => {
          if (!deadline.reportValidity()) return;
          await rpc("hc_v7_meal_config", {
            p_date: sel.value,
            p_available: [...defaults],
            p_deadline: deadline.value + ":00+05:30",
          });
          await load();
        }),
      );
      body.append(config);
    }
    if (!day) {
      body.append(E("p", "No menu published."));
      return;
    }
    body.append(
      E(
        "p",
        (day.closed ? "Closed" : "Open") +
          " · Deadline " +
          new Date(day.deadline).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }),
      ),
    );
    const roster = await rpc("hc_v7_meal_report", { p_date: sel.value });
    if (g !== seq || !dialog.open || !active()) return;
    if (/^Student/i.test(role()) && !day.closed && sel.value === tomorrow()) {
      const get = checks(
        body,
        day.available.filter((k) => defaults.includes(k)),
        roster[0]?.meals || [],
      );
      body.append(
        btn("Submit selections", async () => {
          const meals = get();
          if (!meals.length && !confirm("Confirm no meals for this day?"))
            return;
          await rpc("hc_v7_meal_submit", { p_date: sel.value, p_meals: meals });
          await load();
          status.textContent = "Meal selections saved.";
        }),
      );
    }
    if (staff() && !day.closed && sel.value === tomorrow())
      body.append(
        btn("Remind students without a response", async () => {
          if (
            !confirm(
              "Send one reminder to each eligible student who has not responded?",
            )
          )
            return;
          const n = await rpc("hc_v7_meal_remind", { p_date: sel.value });
          status.textContent =
            n +
            " student reminder(s) queued in inbox. Push delivery is not confirmed.";
        }),
      );
    if (staff() && !day.closed)
      body.append(
        btn("Close registrations", async () => {
          if (confirm("Close registrations for this date?")) {
            await rpc("hc_v7_meal_close", { p_date: sel.value });
            await load();
          }
        }),
      );
    const results = E("div"),
      search = E("input"),
      room = E("select");
    search.type = "search";
    search.placeholder = "Student or admission number";
    room.append(new Option("All rooms", ""));
    for (const n of [
      ...new Set(roster.map((r) => r.room_number).filter(Boolean)),
    ].sort())
      room.append(new Option(n, n));
    if (staff()) body.append(search, room);
    body.append(results);
    search.oninput = room.onchange = render;
    function render() {
      results.replaceChildren();
      const rows = roster.filter(
        (r) =>
          (!room.value || room.value === r.room_number) &&
          (r.student_name + " " + r.admission_number)
            .toLowerCase()
            .includes(search.value.toLowerCase()),
      );
      const wrap = E("div");
      wrap.style.overflowX = "auto";
      const table = E("table");
      table.style.width = "100%";
      const tr = (values, tag = "td") => {
        const r = E("tr");
        values.forEach((v) => {
          const c = E(tag, v);
          c.style.padding = "8px";
          r.append(c);
        });
        return r;
      };
      table.append(
        tr(
          [
            "Student",
            "Admission",
            "Room",
            ...names,
            "Meals selected",
            "Response",
          ],
          "th",
        ),
      );
      for (const r of rows)
        table.append(
          tr([
            r.student_name,
            r.admission_number,
            r.room_number || "—",
            ...keys.map((k) =>
              r.meals === null ? "—" : r.meals.includes(k) ? "Yes" : "No",
            ),
            String(r.meals?.length ?? 0),
            r.meals === null
              ? "No response"
              : r.meals.length
                ? "Submitted"
                : "No meals",
          ]),
        );
      if (staff()) {
        const totals = keys.map(
          (k) => rows.filter((r) => r.meals?.includes(k)).length,
        );
        table.append(
          tr(
            [
              "Totals",
              "",
              "",
              ...totals.map(String),
              String(totals.reduce((a, b) => a + b, 0)),
              rows.filter((r) => r.meals !== null).length + "/" + rows.length,
            ],
            "th",
          ),
        );
        const responses = rows.filter((r) => r.meals !== null).length;
        const stats = E("div");
        stats.className = "hc-stats";
        for (const [label, value] of [
          ["Registered", rows.length],
          ["Responses", responses],
          ["Awaiting", rows.length - responses],
          ["Portions", totals.reduce((a, b) => a + b, 0)],
          ...names.map((n, i) => [n, totals[i]]),
        ]) {
          const box = E("div");
          box.append(E("strong", String(value)), E("small", label));
          stats.append(box);
        }
        results.append(stats);
        results.append(
          btn("Export CSV", () => {
            const safe = (v) =>
              '"' +
              String(v)
                .replace(/^[=+\-@\t\r]/, "'$&")
                .replace(/"/g, '""') +
              '"';
            const csv = [
              [
                "Student",
                "Admission",
                "Room",
                ...names,
                "Meals selected",
                "Response",
              ],
              ...rows.map((r) => [
                r.student_name,
                r.admission_number,
                r.room_number || "",
                ...keys.map((k) =>
                  r.meals === null ? "" : r.meals.includes(k) ? "Yes" : "No",
                ),
                String(r.meals?.length ?? 0),
                r.meals === null
                  ? "No response"
                  : r.meals.length
                    ? "Submitted"
                    : "No meals",
              ]),
            ]
              .map((r) => r.map(safe).join(","))
              .join("\n");
            const u = URL.createObjectURL(
              new Blob([csv], { type: "text/csv" }),
            );
            const a = E("a");
            a.href = u;
            a.download = "meals-" + sel.value + ".csv";
            a.click();
            setTimeout(() => URL.revokeObjectURL(u), 1000);
          }),
        );
      }
      wrap.append(table);
      results.append(wrap, E("p", "Selections are not proof of consumption."));
    }
    render();
  }
  db.auth.onAuthStateChange((event) => {
    if (
      event === "SIGNED_OUT" ||
      event === "SIGNED_IN" ||
      event === "USER_UPDATED"
    ) {
      ++seq;
      body.replaceChildren();
      status.textContent = "";
      if (dialog.open) dialog.close();
    }
  });
  let last = "";
  setInterval(() => {
    const k = active() ? role() : "";
    panel.hidden = !k;
    if (k !== last) {
      last = k;
      ++seq;
      body.replaceChildren();
      if (dialog.open) dialog.close();
    }
  }, 500);
})();
