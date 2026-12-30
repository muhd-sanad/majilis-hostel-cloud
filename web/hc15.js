(() => {
  const db = window.hcClient,
    centre = document.querySelector(".hc-centre"),
    dash = document.querySelector("#dashboard");
  if (!db || !centre) return;
  const el = (t, txt, cls) => {
    let e = document.createElement(t);
    if (txt != null) e.textContent = txt;
    if (cls) e.className = cls;
    return e;
  };
  const rpc = async (n, a = {}) => {
    const { data, error } = await db.rpc(n, a);
    if (error) throw error;
    return data;
  };
  const d = el("dialog", null, "hc14 simple15");
  document.body.append(d);
  let cycle = 0;
  function begin(title) {
    const id = ++cycle;
    const head = el("header"),
      main = el("main"),
      foot = el("footer"),
      status = el("span");
    status.role = "status";
    head.append(
      el("h2", title),
      button("Close", () => d.close()),
    );
    foot.append(status);
    d.replaceChildren(head, main, foot);
    d.setAttribute("aria-label", title);
    d.showModal();
    return { main, foot, status, ok: () => id === cycle && d.open };
  }
  function button(txt, fn) {
    const b = el("button", txt);
    b.type = "button";
    b.onclick = async () => {
      b.disabled = true;
      const s = d.querySelector("footer span");
      try {
        await fn();
      } catch (e) {
        const node = s?.isConnected ? s : d.querySelector("footer span");
        if (node) node.textContent = e.message;
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  function toggle(target, key, label) {
    const wrap = el("label", label);
    const x = el("input");
    x.type = "checkbox";
    x.checked = !!target[key];
    x.onchange = () => (target[key] = x.checked);
    wrap.append(x);
    return wrap;
  }
  function field(target, key, label, type, min, max) {
    const wrap = el("label", label),
      x = el("input");
    x.type = type;
    x.value = target[key];
    if (min) x.min = min;
    if (max) x.max = max;
    x.required = true;
    x.oninput = () =>
      (target[key] = type === "number" ? Number(x.value) : x.value);
    wrap.append(x);
    return wrap;
  }
  const settings = button("Notification settings", async () => {
    const { main, foot, status, ok } = begin("Notification settings");
    status.textContent = "Loading…";
    const data = await rpc("hc14_settings");
    if (!ok()) return;
    status.textContent = "";
    const s = data.settings;
    const nav = el("div", null, "tabs16");
    main.before(nav);
    const pages = ["Schedule", "Channels", "Rules", "Activity"].map(
      (name, index) => {
        const section = el("section", null, "page16");
        section.hidden = index !== 0;
        main.append(section);
        const b = el("button", name);
        b.type = "button";
        b.setAttribute("aria-pressed", String(!index));
        b.onclick = () => {
          for (const page of pages) page.hidden = page !== section;
          for (const tab of nav.children)
            tab.setAttribute("aria-pressed", String(tab === b));
          main.scrollTop = 0;
        };
        nav.append(b);
        return section;
      },
    );
    let current = pages[0];
    const group = (label) => {
      current.append(el("h3", label));
      const box = el("div", null, "hc14-grid");
      current.append(box);
      return box;
    };
    group("Automatic fee reminders").append(
      toggle(s, "enabled", "Schedule reminders"),
      field(s, "time", "Time · India", "time"),
    );

    const timing = group("Reminder days");
    timing.classList.add("days16");
    for (const [key, label] of [
      ["before7", "Before · 1"],
      ["before3", "Before · 2"],
      ["before1", "Before · 3"],
      ["late3", "After · 1"],
      ["late7", "After · 2"],
    ]) {
      const rule = s.rules[key],
        value = { n: Math.abs(rule.day) },
        f = field(
          value,
          "n",
          label,
          "number",
          key.startsWith("before") ? 1 : 2,
          90,
        );
      f.oninput = () =>
        (rule.day = value.n * (key.startsWith("before") ? -1 : 1));
      f.querySelector("input").setAttribute("aria-label", label);
      f.firstChild.textContent = key.startsWith("before")
        ? "Days before"
        : "Days after";
      timing.append(f);
    }
    pages[0].append(
      el(
        "p",
        "The first overdue alert runs one day after the deadline. Change its channels under Rules.",
      ),
    );
    current = pages[1];
    group("Connected services").append(
      toggle(s, "email", "Brevo email"),
      toggle(s, "whatsapp", "WhatsApp API"),
      field(s, "limit", "Email cap · 24h", "number", 1, 300),
      field(s, "wa_limit", "WhatsApp cap · 24h", "number", 1, 9999),
    );
    current.append(
      el(
        "p",
        " WhatsApp may incur charges. Only verified, opted-in numbers qualify. App combines inbox and Firebase push.",
      ),
    );
    const grid = el("div", null, "channels15");
    pages[2].append(el("h3", "Who receives each update?"), grid);
    const lines = [
      ["Fee reminders", ["before7", "before3", "before1", "due"]],
      ["Overdue", ["late", "late3", "late7"]],
      ["New fee", ["new"]],
      ["Deadline extended", ["extended"]],
      ["Partial payment", ["partial"]],
      ["Full payment", ["paid"]],
      ["Announcements", ["family"]],
      ["Attendance & corrections", ["attendance"]],
      ["Leave & late entry", ["leave"]],
      ["Hostel movements", ["move"]],
      ["Meal reminder", ["meal"]],
    ];
    for (const [name, codes] of lines) {
      const row = el("div", null, "line15");
      row.append(el("strong", name));
      for (const [k, label] of [
        ["student", "Student"],
        ["parent", "Parent"],
        ["inbox", "App"],
        ["email", "Email"],
        ["wa", "WhatsApp"],
      ]) {
        const input = el("input"),
          lab = el("label", label);
        input.type = "checkbox";
        input.setAttribute("aria-label", name + " " + label);
        const appOnly =
          ["attendance", "leave", "move", "meal"].includes(codes[0]) &&
          ["email", "wa"].includes(k);
        const values = codes.flatMap((c) =>
          k === "inbox"
            ? [s.rules[c].inbox, s.rules[c].push]
            : [!!s.rules[c][k]],
        );
        input.checked = !appOnly && values.every(Boolean);
        input.indeterminate =
          !appOnly && values.some(Boolean) && !values.every(Boolean);
        const apply = () =>
          codes.forEach((c) => {
            s.rules[c][k] = input.checked;
            if (k === "inbox") s.rules[c].push = input.checked;
          });
        input.onchange = apply;
        if (appOnly) {
          input.disabled = true;
          apply();
        } else if (k === "wa" && !input.indeterminate) apply();
        lab.prepend(input);
        row.append(lab);
      }
      grid.append(row);
    }
    pages[2].append(
      el(
        "p",
        "A dash means mixed settings. Tick or clear to update the whole group.",
      ),
    );
    const log = el("details", null, "hc13-box");
    log.append(el("summary", "Recent delivery activity"));
    for (const [name, items] of [
      ["WhatsApp", data.wa_recent],
      ["Email", data.recent],
    ]) {
      log.append(el("strong", name));
      if (!items?.length) log.append(el("p", "No recent messages."));
      for (const x of items || [])
        log.append(
          el(
            "p",
            (lines.find(([, codes]) => codes.includes(x.code))?.[0] || x.code) +
              " · " +
              x.state +
              " · " +
              new Date(x.created).toLocaleString() +
              (x.reason ? " · " + x.reason : ""),
          ),
        );
    }
    log.open = true;
    pages[3].append(log);
    foot.append(
      button("Save settings", async () => {
        const bad = [...main.querySelectorAll("input")].find(
          (x) => !x.checkValidity(),
        );
        if (bad) {
          nav.children[pages.indexOf(bad.closest(".page16"))].click();
          bad.reportValidity();
          return;
        }
        if (
          s.whatsapp &&
          !confirm(
            "Enable the selected WhatsApp rules? Meta may charge for each delivered template.",
          )
        )
          return;
        const out = await rpc("hc14_settings", {
          p_save: s,
          p_revision: data.revision,
        });
        data.revision = out.revision;
        status.textContent = "Settings saved.";
      }),
    );
  });
  settings.className = "hc14-start";
  centre.querySelector("h2").after(settings);
  const change = button("Change WhatsApp number", async () => {
    const { main, foot, status, ok } = begin("WhatsApp number");
    const x = await rpc("hc15_phone");
    if (!ok()) return;
    const number = el("input");
    number.type = "tel";
    number.placeholder = "+91 9876543210";
    number.value = x.phone || "";
    main.append(
      el(
        "p",
        x.verified
          ? "Verified"
          : "A new number must be verified by management.",
      ),
      number,
      toggle(x, "consent", "Allow WhatsApp fee notices and announcements"),
      el(
        "small",
        "Clear consent and save to stop WhatsApp and remove the linked number.",
      ),
    );
    foot.append(
      button("Save number", async () => {
        await rpc("hc15_phone", { p_phone: number.value, p_opt: !!x.consent });
        status.textContent = x.consent
          ? "Saved for verification."
          : "WhatsApp removed.";
      }),
    );
  });
  change.className = "secondary";
  change.hidden = true;
  document.querySelector(".hc-fees").append(change);
  const verify = button("Verify WhatsApp numbers", async () => {
    const { main, ok } = begin("WhatsApp verification");
    function render(rows) {
      if (!ok()) return;
      main.replaceChildren(
        el(
          "p",
          "Confirm ownership with the account holder before verifying. Only numbers submitted by users appear here.",
        ),
      );
      if (!rows.length) main.append(el("p", "No submitted numbers."));
      for (const x of rows) {
        const line = el("section", null, "hc13-box");
        line.append(
          el("strong", x.name + " · " + x.role),
          el("p", x.phone),
          button(
            x.verified ? "Revoke verification" : "Verify number",
            async () => {
              if (
                confirm(
                  (x.verified
                    ? "Revoke verification for "
                    : "Confirmed ownership of ") +
                    x.phone +
                    " for " +
                    x.name +
                    "?",
                )
              )
                render(
                  await rpc("hc15_verify", {
                    p_user: x.id,
                    p_expected: x.phone,
                    p_remove: x.verified,
                  }),
                );
            },
          ),
        );
        main.append(line);
      }
    }
    render(await rpc("hc15_verify"));
  });
  document.querySelector(".hc-reminders").append(verify);
  function reset() {
    cycle++;
    if (d.open) d.close();
    d.replaceChildren();
    change.hidden =
      !["student", "parent"].includes(document.body.dataset.hcDashboardRole) ||
      !dash.classList.contains("active");
  }
  new MutationObserver(reset).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  new MutationObserver(reset).observe(dash, {
    attributes: true,
    attributeFilter: ["class"],
  });
  db.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT") reset();
  });
  reset();
})();
