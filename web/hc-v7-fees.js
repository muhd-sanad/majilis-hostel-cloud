(() => {
  const db = window.hcClient,
    dash = document.querySelector("#dashboard"),
    host = dash?.querySelector(".reading");
  if (!db || !host) return;
  const el = (tag, t) => {
    const e = document.createElement(tag);
    if (t !== undefined) e.textContent = t;
    return e;
  };
  const rpc = async (n, a = {}) => {
    const r = await db.rpc(n, a);
    if (r.error) throw r.error;
    return r.data;
  };
  const panel = el("section");
  panel.className = "hc-service hc-fees";
  let group = host.querySelector(".hc-services");
  if (!group) {
    group = document.createElement("div");
    group.className = "hc-services";
    document.getElementById("dashboard-message").after(group);
  }
  group.append(panel);
  panel.innerHTML =
    '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h4"/></svg><h3>Hostel fees</h3><p>Balances, due dates and payment history</p>';
  panel.hidden = true;
  const alert = el("section");
  alert.hidden = true;
  alert.className = "due23";
  alert.setAttribute("role", "status");
  host.prepend(alert);

  const status = el("p"),
    body = el("div");
  const dialog = el("dialog");
  dialog.style.cssText =
    "position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;overflow:auto;padding:20px;box-sizing:border-box";
  dialog.classList.add("hc-sheet");
  document.body.append(dialog);
  let generation = 0;
  const btn = (t, fn) => {
    const b = el("button", t);
    b.type = "button";
    b.className = "secondary";
    b.onclick = async () => {
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        status.textContent = e.message || String(e);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  let paymentView = false,
    messView = false;
  const isMess = (r) =>
    /^mess fee(?:s)?(?:\s|$|·)/i.test(String(r.label || ""));
  dialog.classList.add("fees15");
  panel.append(
    btn("Hostel fees", async () => {
      paymentView = false;
      messView = false;
      dialog.showModal();
      await refresh();
    }),
  );
  panel.append(
    btn("Payment records", async () => {
      paymentView = true;
      messView = false;
      dialog.showModal();
      await refresh();
    }),
  );
  panel.append(
    btn("Mess fees", async () => {
      messView = true;
      paymentView = false;
      dialog.showModal();
      await refresh();
    }),
  );
  const top16 = document.createElement("div");
  top16.className = "top16";
  dialog.append(top16);
  top16.append(
    el("h2", "Hostel Fees"),
    btn("Close", () => dialog.close()),
    btn("Refresh", refresh),
  );
  dialog.append(status, body);
  const role = () =>
    document.querySelector("#dashboard-title")?.textContent || "";
  const active = () =>
    dash.classList.contains("active") &&
    /^(Master|Admin|Student|Parent) Dashboard/i.test(role());
  const money = (n) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
    }).format(Number(n));
  async function refresh() {
    const g = ++generation;
    panel.hidden = !active();
    alert.hidden = true;
    body.replaceChildren();
    if (!active()) {
      if (dialog.open) dialog.close();
      return;
    }
    try {
      let rows = await rpc("hc_v7_fee_list");
      if (g !== generation || !active()) return;
      const admin = /^(Master|Admin)/i.test(role());
      const overdue = rows.filter((r) => r.status === "overdue");
      if (!admin && overdue.length) {
        alert.replaceChildren();
        for (const mess of [false, true]) {
          const group = overdue.filter((x) => isMess(x) === mess);
          if (!group.length) continue;
          const card = el("div"),
            copy = el("div"),
            first = group.map((x) => x.extended_until || x.due_date).sort()[0];
          copy.append(
            el("strong", (mess ? "Mess" : "Hostel") + " fee overdue"),
            el(
              "small",
              "Due since " +
                new Date(first + "T12:00:00").toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }),
            ),
          );
          card.append(
            el("span", "!"),
            copy,
            el(
              "b",
              money(
                group.reduce(
                  (n, x) => n + Number(x.amount) - Number(x.paid),
                  0,
                ),
              ),
            ),
            btn("Review →", async () => {
              messView = mess;
              paymentView = false;
              dialog.showModal();
              await refresh();
              const st = body.querySelector('[aria-label="Payment status"]');
              if (st) {
                st.value = "overdue";
                st.dispatchEvent(new Event("change"));
              }
            }),
          );
          alert.append(card);
        }
        alert.hidden = false;
      }
      panel.querySelector("p").textContent = rows.length
        ? money(
            rows.reduce((s, r) => s + Number(r.amount) - Number(r.paid), 0),
          ) +
          " outstanding across all fees · " +
          overdue.length +
          " overdue"
        : "No fees assigned";
      if (!dialog.open) return;
      status.textContent = "";
      if (!paymentView || messView)
        rows = rows.filter((r) => isMess(r) === messView);

      dialog.querySelector("h2").textContent = paymentView
        ? "Payment records"
        : messView
          ? "Mess fees"
          : "Hostel fees";
      body.className = "fees15body";
      const switcher = el("div");
      switcher.className = "switch15";
      switcher.append(
        btn(
          paymentView
            ? messView
              ? "View mess fees"
              : "View fees"
            : "Payment records",
          async () => {
            paymentView = !paymentView;
            await refresh();
          },
        ),
      );
      switcher.append(
        btn(messView ? "Hostel fees" : "Mess fees", async () => {
          messView = !messView;
          paymentView = false;
          await refresh();
        }),
      );
      body.append(switcher);
      if (admin && !paymentView) {
        const students = await rpc("hc_v7_fee_students");
        if (g !== generation) return;

        const box = el("dialog");
        box.className = "assign18 assign19";
        box.hidden = true;
        const add = btn(
            messView ? "+ Individual mess fee" : "+ Assign fees",
            () => toggle(true, false),
          ),
          extra = btn(messView ? "+ Bulk mess fee" : "+ Additional fee", () =>
            toggle(true, true),
          ),
          cancel = btn("Cancel", () => toggle(false));
        let individual = false;
        function toggle(show, additional = false) {
          box.hidden = !show;
          if (show) {
            individual = messView && !additional;
            chosen.clear();
            search.value = "";
            desc.value = "";
            amt.value = "";
            date.value = "";
            period.value = "";
            type.replaceChildren(
              ...(messView
                ? [new Option("Mess fee", "mess")]
                : additional
                  ? [
                      new Option("Hostel program fee", "program"),
                      new Option("Maintenance fee", "maintenance"),
                      new Option("Other additional fee", "other"),
                    ]
                  : [
                      new Option("Monthly hostel fee", "monthly"),
                      new Option("Yearly fee · instalments", "yearly"),
                    ]),
            );
            tools.hidden = individual;
            render();
            type.onchange();
            box.showModal();
          } else if (box.open) box.close();
          add.setAttribute("aria-expanded", String(show));
          if (show) {
            search.focus();
            box.scrollIntoView({ block: "start" });
          } else add.focus();
        }
        add.className = "primary18";
        add.setAttribute("aria-expanded", "false");
        switcher.prepend(add, extra);
        box.addEventListener("cancel", (e) => {
          e.preventDefault();
          toggle(false);
        });
        body.append(box);
        const search = el("input"),
          results = el("div"),
          selected = el("div"),
          fields = el("div"),
          tools = el("div"),
          error = el("p");
        error.setAttribute("role", "alert");
        results.className = "results18";
        fields.className = "fields18";
        selected.className = "selected18";
        search.type = "search";
        search.placeholder = "Search by name or admission number";
        search.setAttribute("aria-label", search.placeholder);
        const chosen = new Map(),
          matches = () =>
            students.filter((x) =>
              (x.full_name + " " + x.admission_number)
                .toLowerCase()
                .includes(search.value.trim().toLowerCase()),
            );
        function render() {
          results.replaceChildren();
          selected.replaceChildren();
          const found = matches();
          for (const x of found) {
            const line = el("label"),
              check = el("input");
            check.type = individual ? "radio" : "checkbox";
            if (individual) check.name = "mess-individual-student";
            check.checked = chosen.has(x.id);
            check.onchange = () => {
              if (check.checked) {
                if (individual) chosen.clear();
                chosen.set(x.id, x);
              } else chosen.delete(x.id);
              sync();
            };
            line.append(
              check,
              el("strong", x.full_name),
              el("small", "Adm. " + x.admission_number),
            );
            results.append(line);
          }
          if (!found.length) results.append(el("p", "No students found."));
          sync();
        }
        function sync() {
          selected.replaceChildren();
          fields.hidden = !chosen.size;
          error.textContent = "";
          for (const x of chosen.values()) {
            const remove = btn(
              x.full_name + " · " + x.admission_number + " ×",
              () => {
                chosen.delete(x.id);
                render();
              },
            );
            remove.setAttribute(
              "aria-label",
              "Remove " + x.full_name + " " + x.admission_number,
            );
            selected.append(remove);
          }
        }
        tools.append(
          btn("Select all students", () => {
            for (const x of students) chosen.set(x.id, x);
            render();
          }),
          btn("Select matching", () => {
            for (const x of matches()) chosen.set(x.id, x);
            render();
          }),
          btn("Clear selection", () => {
            chosen.clear();
            render();
          }),
        );
        search.oninput = render;
        const type = el("select"),
          period = el("input"),
          desc = el("input"),
          amt = el("input"),
          date = el("input");
        type.append(
          new Option("Monthly hostel fee", "monthly"),
          new Option("Hostel program fee", "program"),
          new Option("Maintenance fee", "maintenance"),
          new Option("Other additional fee", "other"),
        );
        period.type = "month";
        period.placeholder = "YYYY-MM";
        amt.type = "number";
        amt.min = "0.01";
        amt.step = "0.01";
        amt.placeholder = "0.00";
        date.type = "date";
        desc.placeholder = "Optional fee details";
        function field(title, input) {
          const l = el("label", title);
          l.append(input);
          fields.append(l);
          return l;
        }
        fields.append(el("h3", "Fee details"));
        field("Fee type", type);
        const mo = field("Fee month", period);

        const months = el("select");
        for (let i = 2; i <= 12; i++)
          months.append(new Option(i + " months", i));
        months.value = "10";
        const ml = field("Instalments", months);
        field("Description", desc).className = "wide18";
        const amountLabel = field("Amount per student (₹)", amt),
          dateLabel = field("Due date", date),
          schedule = el("div");
        schedule.className = "wide18 plan23";
        fields.append(schedule);
        function preview23() {
          const year = type.value === "yearly";
          mo.hidden = !["monthly", "mess"].includes(type.value);
          ml.hidden = schedule.hidden = !year;
          amountLabel.firstChild.nodeValue = year
            ? "Yearly total per student (₹)"
            : "Amount per student (₹)";
          dateLabel.firstChild.nodeValue = year ? "First due date" : "Due date";
          schedule.replaceChildren();
          if (!year) return;
          let n = Number(months.value),
            p = Math.round(Number(amt.value) * 100);
          schedule.append(
            el(
              "strong",
              p >= n
                ? money(p / 100) + " over " + n + " months"
                : "Enter the total and first due date",
            ),
          );
          if (!date.value || p < n) return;
          const [y, m, day] = date.value.split("-").map(Number);
          for (let i = 0; i < n; i++) {
            let line = el("div"),
              due = new Date(
                y,
                m - 1 + i,
                Math.min(day, new Date(y, m + i, 0).getDate()),
              );
            line.append(
              el(
                "span",
                due.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }),
              ),
              el("b", money((Math.floor(p / n) + (i < p % n ? 1 : 0)) / 100)),
            );
            schedule.append(line);
          }
        }
        type.onchange =
          months.onchange =
          amt.oninput =
          date.oninput =
            preview23;
        const save = btn("Create fee", async () => {
          const ids = [...chosen.keys()],
            monthly = ["monthly", "mess"].includes(type.value);
          if (
            !ids.length ||
            (type.value === "other" && !desc.value.trim()) ||
            !date.value ||
            !amt.value ||
            !amt.checkValidity() ||
            (monthly && !/^[0-9]{4}-(0[1-9]|1[012])$/.test(period.value))
          ) {
            error.textContent = "Check the fee details, amount and due date.";
            return;
          }
          const annual = type.value === "yearly";
          const name = annual
            ? "Yearly fee · " + months.value + " instalments"
            : monthly
              ? (messView ? "Mess fee · " : "Monthly hostel fee · ") +
                new Date(period.value + "-01T12:00:00").toLocaleDateString(
                  "en-IN",
                  { month: "short", year: "numeric" },
                ) +
                (desc.value.trim() ? " · " + desc.value.trim() : "")
              : type.options[type.selectedIndex].text +
                (desc.value.trim() ? " · " + desc.value.trim() : "");
          if (
            !confirm(
              name +
                " — " +
                money(amt.value) +
                " each for " +
                ids.length +
                " student(s), first due " +
                date.value +
                (annual
                  ? ". All instalments will be created now. Only the first triggers a new fee notice. Continue?"
                  : "?"),
            )
          )
            return;
          try {
            if (annual || type.value === "monthly")
              await rpc("hc23_plan", {
                p_students: ids,
                p_label: annual ? desc.value.trim() : name,
                p_amount: Number(amt.value),
                p_due: date.value,
                p_period:
                  (annual ? date.value.slice(0, 7) : period.value) + "-01",
                p_months: annual ? Number(months.value) : 1,
              });
            else
              await rpc("hc_v7_fee_group", {
                p_students: ids,
                p_label: name,
                p_amount: Number(amt.value),
                p_due: date.value,
              });
          } catch (e) {
            error.textContent = e.message || "Could not create fee.";
            return;
          }
          if (g !== generation) return;
          toggle(false);
          dialog.scrollTop = 0;
          await refresh();
          if (!status.textContent)
            status.textContent = "Fee created successfully.";
        });
        save.className = "primary18";
        fields.append(error, save);
        box.append(
          el(
            "h3",
            messView
              ? "Assign mess fees · Choose students"
              : "Assign fees · Choose students",
          ),
          search,
          results,
          tools,
          selected,
          fields,
          cancel,
        );
        render();
      }
      const filter = el("input");
      filter.type = "search";
      filter.placeholder = "Search fee or student";
      const kind = el("select");
      for (const x of ["all", "paid", "unpaid", "partial", "overdue"]) {
        const o = el("option", x);
        o.value = x;
        kind.append(o);
      }
      const month = el("input");
      month.type = "month";
      const summary = el("div");
      summary.className = "totals16";
      const year = el("select");
      year.append(new Option("All due years", ""));
      for (const y of [
        ...new Set(
          rows.map((r) => (r.extended_until || r.due_date).slice(0, 4)),
        ),
      ]
        .sort()
        .reverse())
        year.append(new Option(y, y));
      year.onchange = () => {
        month.value = "";
        update();
      };
      month.setAttribute("aria-label", "Due month");

      if (admin && paymentView) {
        const report = el("section"),
          from = el("input"),
          to = el("input"),
          out = el("div");
        report.className = "plan23";
        report.hidden = true;
        for (const [t, input] of [
          ["From", from],
          ["To", to],
        ]) {
          input.type = "date";
          input.value = new Date().toLocaleDateString("sv-SE", {
            timeZone: "Asia/Kolkata",
          });
          const label = el("label", t);
          label.append(input);
          report.append(label);
        }
        let rev = 0;
        async function load() {
          const serial = ++rev;
          out.textContent = "Loading…";
          if (!from.value || !to.value || from.value > to.value) {
            out.textContent = "Choose a valid date range.";
            return;
          }
          try {
            const data = await rpc("hc23_received", {
              p_from: from.value,
              p_to: to.value,
              p_mess: messView,
            });
            if (serial !== rev) return;
            out.replaceChildren(
              el(
                "strong",
                money(
                  data.reduce((n, x) => n + Math.round(x.amount * 100), 0) /
                    100,
                ) +
                  " received · " +
                  data.length +
                  " payments (IST)",
              ),
            );
            for (const x of data) {
              const row = el("div"),
                info = el("span", x.student);
              info.append(el("small", x.day + " · " + x.fee));
              row.append(info, el("b", money(x.amount)));
              out.append(row);
            }
          } catch (e) {
            if (serial === rev) out.textContent = e.message;
          }
        }
        from.onchange = to.onchange = load;
        report.append(out);
        body.append(report);
        switcher.append(
          btn("Money received", async () => {
            report.hidden = !report.hidden;
            if (!report.hidden) await load();
          }),
        );
      }
      kind.setAttribute("aria-label", "Payment status");
      year.setAttribute("aria-label", "Due year");
      const opts = el("details");
      opts.className = "hc13-box";
      opts.append(
        el("summary", "Filter by status or due date"),
        kind,
        year,
        month,
      );
      const count = el("h3");
      body.prepend(
        el("h3", paymentView ? "Collections overview" : "Fee overview"),
        summary,
      );
      body.append(count);
      dialog.scrollTop = 0;
      body.append(filter, opts);
      const tabs = el("div");
      tabs.className = "fee19-tabs";
      for (const [value, label] of [
        ["all", "All fees"],
        ["unpaid", "Pending"],
        ["partial", "Partially paid"],
        ["overdue", "Overdue"],
        ["paid", "Paid"],
      ]) {
        const b = btn(label, () => {
          kind.value = value;
          update();
        });
        b.dataset.filter = value;
        tabs.append(b);
      }
      body.append(tabs);
      filter.setAttribute("aria-label", "Search fee or student");
      const list = el("div");
      const empty = el("p", "No matching fees.");
      body.append(list, empty);
      const visible = () =>
        rows.filter(
          (r) =>
            (kind.value === "all" || r.status === kind.value) &&
            ((!month.value &&
              (!year.value ||
                (r.extended_until || r.due_date).startsWith(year.value))) ||
              (month.value &&
                (r.extended_until || r.due_date).startsWith(month.value))) &&
            (r.student_name + " " + r.label)
              .toLowerCase()
              .includes(filter.value.toLowerCase()),
        );
      function update() {
        const filtered = visible();
        for (const b of tabs.children)
          b.setAttribute(
            "aria-pressed",
            String(b.dataset.filter === kind.value),
          );
        const ids = new Set(filtered.map((r) => r.id));
        for (const item of list.children)
          item.hidden = !ids.has(item.dataset.fee);
        const paid = rows.reduce((sum, x) => sum + Number(x.paid), 0);
        const total = rows.reduce((sum, x) => sum + Number(x.amount), 0);
        count.textContent =
          (paymentView ? "Payment records" : "Students & fees") +
          " · " +
          filtered.length;
        summary.replaceChildren();
        for (const [name, value] of [
          ["Total fees", total],
          ["Collected", paid],
          ["Outstanding", total - paid],
        ]) {
          const metric = el("div");
          metric.append(el("small", name), el("strong", money(value)));
          summary.append(metric);
        }
        empty.hidden = filtered.length > 0;
      }
      filter.oninput = kind.onchange = update;
      month.onchange = () => {
        year.value = "";
        update();
      };
      if (admin)
        body.append(
          btn("Export filtered fees CSV", () => {
            const esc = (v) =>
              '"' +
              String(v ?? "")
                .replace(/^[=+\-@]/, "'$&")
                .replace(/"/g, '""') +
              '"';
            const csv = [
              ["Student", "Fee", "Amount", "Paid", "Balance", "Due", "Status"],
              ...visible().map((r) => [
                r.student_name,
                r.label,
                r.amount,
                r.paid,
                Number(r.amount) - Number(r.paid),
                r.extended_until || r.due_date,
                r.status,
              ]),
            ]
              .map((r) => r.map(esc).join(","))
              .join("\n");
            const url = URL.createObjectURL(
              new Blob([csv], { type: "text/csv" }),
            );
            const a = el("a");
            a.href = url;
            a.download = "hostel-fees.csv";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }),
        );
      for (const r of rows) {
        const item = el("section");
        item.style.cssText =
          "border:1px solid #aaa;border-radius:10px;padding:12px;margin:10px 0";
        const info = el("div");
        info.className = "feeTop16";
        const tag = el(
          "span",
          {
            unpaid: "Pending",
            partial: "Partially paid",
            overdue: "Overdue",
            paid: "Paid",
          }[r.status] || r.status,
        );
        tag.className = "badge16";
        tag.dataset.status = r.status;
        info.append(el("h4", r.student_name), tag);
        const due = new Date(
          (r.extended_until || r.due_date) + "T00:00:00",
        ).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        const bar = el("progress");
        bar.max = Number(r.amount) || 1;
        bar.value = Number(r.paid);
        bar.setAttribute("aria-label", "Fee collected");
        const history = el("div");
        history.className = "ledger16";
        history.hidden = true;
        const open = btn("Payment history", async () => {
          if (!history.hidden) {
            history.hidden = true;
            open.setAttribute("aria-expanded", "false");
            return;
          }
          const payments = await rpc("hc_v7_fee_history", { p_fee: r.id });
          if (g !== generation || !dialog.open) return;
          history.replaceChildren(el("strong", "Payment history · IST"));
          if (!payments.length)
            history.append(el("p", "No payments recorded."));
          for (const x of payments) {
            const row = el("div");
            row.append(
              el(
                "time",
                new Date(x.created_at).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Kolkata",
                }),
              ),
              el("b", money(x.amount)),
            );
            history.append(row);
          }
          history.hidden = false;
          open.setAttribute("aria-expanded", "true");
          history.scrollIntoView({ block: "nearest" });
        });
        open.setAttribute("aria-expanded", "false");
        item.append(
          info,
          el(
            "p",
            (/^\d+(\.00)?$/.test(r.label)
              ? "Hostel fee · " + r.label
              : r.label) +
              " · Due " +
              due,
          ),
          ...(paymentView ? [] : [bar]),
          el("p", money(r.paid) + " paid of " + money(r.amount)),
          el("strong", "Balance · " + money(Number(r.amount) - Number(r.paid))),
          el("br"),
          open,
        );

        if (r.status !== "paid" && !admin)
          item.append(
            btn("Contact management", async () => {
              if (confirm("Ask management to review this fee?")) {
                await rpc("hc13_query_fee", { p_fee: r.id });
                status.textContent = "Review request sent to management.";
                window.alert(status.textContent);
              }
            }),
          );
        if (admin && r.status !== "paid")
          item.append(
            btn("WhatsApp contacts", async () => {
              const targets = await rpc("hc_v7_wa_targets", {
                p_kind: "pending",
              });
              if (g !== generation) return;
              const box = el("div");
              item.querySelector(".hc13-contacts")?.remove();
              box.className = "hc13-contacts";
              for (const t of targets.filter((x) =>
                x.fees.some((y) => y.id === r.id),
              )) {
                const link = el(
                  "a",
                  t.display_name + " · " + t.audience + " ↗",
                );
                link.href =
                  "https://wa.me/" +
                  t.phone.slice(1) +
                  "?text=" +
                  encodeURIComponent(
                    (isMess(r)
                      ? "Majilis Hostel Cloud · Mess Fee Reminder. Please sign in to review your pending mess fee. "
                      : "Majilis Hostel Cloud · Please sign in to review your pending fee. ") +
                      location.origin +
                      "/?view=fees#dashboard",
                  );
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                box.append(link, el("br"));
              }
              if (!box.children.length)
                box.textContent = "No eligible verified numbers.";
              item.append(box);
            }),
          );
        let payBox;
        if (admin) {
          payBox = el("div");
          payBox.className = "pay16";
          payBox.hidden = true;
          const input = el("input");
          input.type = "number";
          input.inputMode = "decimal";
          input.step = "0.01";
          input.min = "0.01";
          input.max = (
            (Math.round(Number(r.amount) * 100) -
              Math.round(Number(r.paid) * 100)) /
            100
          ).toFixed(2);
          input.required = true;
          input.setAttribute("aria-label", "Payment amount in rupees");
          input.placeholder = "0.00";
          const after = el("small", "");
          after.setAttribute("role", "status");
          input.oninput = () =>
            (after.textContent = input.validity.valid
              ? "Remaining after payment · " +
                money(Number(input.max) - Number(input.value))
              : "");
          const start = btn("Record payment", async () => {
            payBox.hidden = !payBox.hidden;
            start.setAttribute("aria-expanded", String(!payBox.hidden));
            if (!payBox.hidden) {
              input.focus();
              payBox.scrollIntoView({ block: "nearest" });
            }
          });
          start.setAttribute("aria-expanded", "false");
          const cancel = btn("Cancel", async () => {
            payBox.hidden = true;
            start.setAttribute("aria-expanded", "false");
            input.value = "";
            after.textContent = "";
            start.focus();
          });
          const submit = btn("Confirm payment", async () => {
            if (!input.reportValidity()) return;
            const v = input.value;
            if (
              !Number.isFinite(Number(v)) ||
              Number(v) <= 0 ||
              Number(v) > Number(r.amount) - Number(r.paid)
            )
              throw Error(
                "Enter a valid amount within the outstanding balance.",
              );
            if (
              !confirm(
                "Record " +
                  money(v) +
                  " for " +
                  r.student_name +
                  " · " +
                  r.label +
                  "?",
              )
            )
              return;
            const key = "hc_fee_pending_" + r.id + "_" + Number(v);
            const request = sessionStorage.getItem(key) || crypto.randomUUID();
            sessionStorage.setItem(key, request);
            await rpc("hc_v7_fee_pay_once", {
              p_fee: r.id,
              p_amount: Number(v),
              p_request: request,
            });
            sessionStorage.removeItem(key);
            await refresh();
          });
          payBox.append(
            el("strong", "Payment amount (₹)"),
            input,
            after,
            submit,
            cancel,
          );
          item.append(
            start,
            btn("Extend due date", async () => {
              const v = prompt("New due date (YYYY-MM-DD)");
              if (!v) return;
              await rpc("hc_v7_fee_extend", { p_fee: r.id, p_until: v });
              await refresh();
            }),
          );
        }

        for (const b of item.querySelectorAll("button")) {
          if (["Record payment", "Payment history"].includes(b.textContent))
            b.hidden =
              !paymentView ||
              (b.textContent === "Record payment" && r.status === "paid");
          else b.hidden = paymentView;
        }
        if (paymentView) {
          if (admin && r.status !== "paid") item.append(payBox);
          item.append(history);
        }
        item.dataset.status = r.status;
        item.classList.add("fee19-card");

        if (
          admin &&
          !paymentView &&
          !Number(r.paid) &&
          !r.extended_until &&
          r.label.startsWith("Monthly hostel fee · ")
        ) {
          const edit = el("div"),
            v = el("input"),
            dt = el("input");
          edit.className = "plan23";
          edit.hidden = true;
          v.type = "number";
          v.min = "0.01";
          v.step = "0.01";
          v.value = r.amount;
          dt.type = "date";
          dt.value = r.due_date;
          for (const [title, input] of [
            ["Amount (₹)", v],
            ["Due date", dt],
          ]) {
            const l = el("label", title);
            l.append(input);
            edit.append(l);
          }
          edit.append(
            btn("Save monthly fee", async () => {
              if (!v.value || !v.checkValidity() || !dt.value)
                throw Error("Check amount and date");
              if (
                !confirm(
                  "Update " +
                    r.student_name +
                    " · " +
                    r.label +
                    " to " +
                    money(v.value) +
                    " due " +
                    dt.value +
                    "?",
                )
              )
                return;
              await rpc("hc23_update", {
                p_id: r.id,
                p_amount: Number(v.value),
                p_due: dt.value,
                p_old: r.amount,
                p_old_due: r.due_date,
              });
              await refresh();
            }),
          );
          item.append(
            btn("Update monthly fee", () => {
              edit.hidden = !edit.hidden;
            }),
            edit,
          );
        }
        item.dataset.fee = r.id;
        list.append(item);
      }
      update();
      if (!rows.length) empty.textContent = "No fee records.";
    } catch (e) {
      if (g === generation) {
        status.textContent = e.message || String(e);
        panel.querySelector("p").textContent =
          "Unable to load fees. Open to retry.";
      }
    }
  }
  db.auth.onAuthStateChange((event) => {
    if (
      event === "SIGNED_OUT" ||
      event === "SIGNED_IN" ||
      event === "USER_UPDATED"
    ) {
      ++generation;
      body.replaceChildren();
      status.textContent = "";
      alert.hidden = true;
      panel.hidden = true;
      panel.querySelector("p").textContent = "Balances and payment history";
      if (dialog.open) dialog.close();
      setTimeout(refresh, 0);
    }
  });

  const target23=new URLSearchParams(location.search).get("view");let requested=["fees","mess"].includes(target23);
  let last = "";
  setInterval(() => {
    const key = active() ? role() : "";

    if (
      requested &&
      /^(Student|Parent) Dashboard/i.test(key) &&
      !document.querySelector("dialog[open]")
    ) {
      requested = false;
      const url = new URL(location.href);
      url.searchParams.delete("view");
      history.replaceState(history.state, "", url);
      panel.querySelectorAll("button")[target23==="mess"?2:0].click();
    }
    if (key !== last) {
      last = key;
      refresh();
    }
  }, 1000);
  setInterval(() => {
    if (active() && !dialog.open) refresh();
  }, 60000);
})();

