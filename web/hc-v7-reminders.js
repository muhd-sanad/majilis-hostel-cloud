(() => {
  const db = window.hcClient,
    dash = document.querySelector("#dashboard"),
    host = dash?.querySelector(".reading");
  if (!db || !host) return;
  const el = (t, s) => {
    const e = document.createElement(t);
    if (s) e.textContent = s;
    return e;
  };
  const rpc = async (n, a = {}) => {
    const r = await db.rpc(n, a);
    if (r.error) throw r.error;
    return r.data;
  };
  const panel = el("section");
  panel.className = "hc-service hc-reminders";
  let group = host.querySelector(".hc-services");
  if (!group) {
    group = document.createElement("div");
    group.className = "hc-services";
    document.getElementById("dashboard-message").after(group);
  }
  group.append(panel);
  panel.innerHTML =
    '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11a9 9 0 0 1-13 8l-5 2 1-5a9 9 0 1 1 17-5 M8 11h8"/></svg><h3>WhatsApp broadcasts</h3><p>Pending fees and custom announcements</p>';
  panel.hidden = true;

  const open = el("button", "Open WhatsApp queue");
  panel.append(open);
  const d = el("dialog");
  d.style.cssText =
    "width:min(94vw,850px);max-height:88vh;overflow:auto;padding:20px";
  d.className = "hc-sheet";
  document.body.append(d);
  const active = () =>
    dash.classList.contains("active") &&
    /^(Master|Admin) Dashboard/i.test(
      document.querySelector("#dashboard-title")?.textContent || "",
    );
  let gen = 0;
  function reset() {
    gen++;
    d.replaceChildren();
    if (d.open) d.close();
  }
  d.classList.add("hc-whatsapp");
  d.setAttribute("aria-label", "WhatsApp broadcasts");
  d.oncancel = reset;
  async function load() {
    reset();
    const g = gen;
    const alive = () => gen === g && d.open && active();
    function button(text, fn) {
      const b = el("button", text);
      b.onclick = fn;
      return b;
    }
    function select(label, options) {
      const s = el("select");
      s.setAttribute("aria-label", label);
      for (const [v, t] of options) s.append(new Option(t, v));
      return s;
    }
    const kind = select("Message type", [
      ["pending", "Hostel / other pending fees"],
      ["mess_pending", "Mess fee reminder"],
      ["mess_overdue", "Overdue mess fee reminder"],
      ["overdue", "Hostel / other overdue fees"],
      ["announcement", "Custom announcement"],
    ]);
    kind.value = "announcement";
    const audience = select("Recipients", []);
    const search = el("input");
    search.type = "search";
    search.placeholder = "Find recipient or student";
    const editor = el("textarea");
    editor.maxLength = 900;
    editor.rows = 4;
    editor.setAttribute("aria-label", "Message template");
    const hint = el("p"),
      status = el("p"),
      count = el("strong"),
      list = el("div"),
      out = el("div"),
      composer = el("div");
    list.className = "wa-list";
    status.setAttribute("role", "status");
    const all = button("Select visible", () => {
      for (const r of visible()) selected.add(r.recipient);
      render();
    });
    const clear = button("Clear", () => {
      selected.clear();
      render();
    });
    const preview = button("Review queue", review);
    const back = button("Edit recipients", () => {
      revision++;
      out.replaceChildren();
      composer.hidden = false;
      status.textContent = "";
    });

    const copy = button("Copy Broadcast Message", async () => {
      if (kind.value !== "announcement") return;
      const shared = editor.value.replaceAll("{name}", "everyone").trim();
      if (!shared || shared === "Dear everyone,") {
        status.textContent = "Write a general notice first.";
        return;
      }
      try {
        await navigator.clipboard.writeText("Majilis Hostel Cloud\n" + shared);
        if (alive())
          status.textContent =
            "Copied. Paste into a WhatsApp broadcast list. Recipient selection stays here.";
      } catch {
        status.textContent =
          "Clipboard unavailable. Copy your general notice manually.";
      }
    });
    copy.className = "hc-copy";
    const compose = el("div"),
      choose = el("div");
    compose.className = choose.className = "step16";
    composer.append(compose, choose);
    compose.append(
      el("h3", "Message & audience"),
      kind,
      audience,
      editor,
      hint,
      copy,
    );
    choose.append(
      el("h3", "Recipients"),
      search,
      count,
      el("br"),
      all,
      clear,
      preview,
      list,
    );
    const head = el("div");
    head.className = "top16";
    head.append(
      el("h2", "WhatsApp broadcasts"),
      button("Reload", load),
      button("Close", reset),
    );
    d.append(
      head,
      button("Verify numbers", () =>
        window.dispatchEvent(new Event("hc-open-contacts")),
      ),
      el("p", "Send in WhatsApp, then confirm each chat here."),
      status,
      composer,
      out,
    );
    d.showModal();
    let revision = 0,
      rows = [],
      selected = new Set(),
      queue = [],
      index = 0;
    const money = (n) =>
      Number(n).toLocaleString("en-IN", { style: "currency", currency: "INR" });
    const total = (r) => r.fees.reduce((s, f) => s + Number(f.balance), 0);
    const visible = () =>
      rows.filter(
        (r) =>
          (!audience.value || audience.value === r.audience) &&
          [r.display_name, ...r.fees.map((f) => f.student)]
            .join(" ")
            .toLowerCase()
            .includes(search.value.trim().toLowerCase()),
      );
    function render() {
      list.replaceChildren();
      const shown = visible();
      count.textContent =
        selected.size + " selected · " + shown.length + " visible";
      preview.disabled = !selected.size;
      if (!shown.length)
        list.append(
          el(
            "p",
            rows.length
              ? "No recipients match this search or audience."
              : kind.value === "announcement"
                ? "No active recipients with a unique verified WhatsApp number. Check contact verification."
                : "No eligible reminders. Verify numbers first. Fee reminders also require a balance and a verified parent link for parents. To send a general message, select Custom announcement.",
          ),
        );
      for (const r of shown) {
        const l = el("label"),
          box = el("input");
        box.type = "checkbox";
        box.checked = selected.has(r.recipient);
        box.onchange = () => {
          if (box.checked) selected.add(r.recipient);
          else selected.delete(r.recipient);
          count.textContent =
            selected.size + " selected · " + shown.length + " visible";
          preview.disabled = !selected.size;
        };
        const info = el("div");
        info.append(
          el("strong", (r.display_name || "Recipient") + " · " + r.audience),
          el(
            "small",
            "•••• " +
              r.phone.slice(-4) +
              (r.fees.length ? " · " + money(total(r)) : "") +
              (r.last_sent
                ? " · Last confirmed " +
                  new Date(r.last_sent).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })
                : ""),
          ),
        );
        l.append(box, info);
        list.append(l);
      }
    }
    async function refresh() {
      const rev = ++revision;
      selected.clear();
      search.value = "";
      rows = [];
      render();
      status.textContent = "Checking recipients…";
      const custom = kind.value === "announcement";
      const mess = kind.value.startsWith("mess_");
      audience.replaceChildren(new Option("All eligible recipients", ""));
      for (const a of custom
        ? ["student", "parent", "warden", "principal", "worker"]
        : ["student", "parent"])
        audience.append(new Option(a[0].toUpperCase() + a.slice(1) + "s", a));
      copy.hidden = !custom;
      editor.readOnly = !custom && !mess;
      editor.value = custom
        ? "Dear {name},\n\n"
        : "Dear {name}, please review your " +
          (kind.value.endsWith("overdue") ? "overdue" : "pending") +
          (mess ? " mess fees." : " hostel or other fees.");
      hint.textContent =
        "Use {name} for the recipient’s name. " +
        (custom
          ? "Shared copy uses “everyone” for {name}. Leave out personal details. Choose your list in WhatsApp."
          : "Private reminders show only the recipient’s fees or their verified child’s fees.");
      try {
        const data = await rpc("hc_v7_wa_targets", { p_kind: kind.value.replace(/^mess_/, "") });
        if (!alive() || rev !== revision) return;
        rows = custom ? data : data.map(r => ({...r, fees: r.fees.filter(f => /^mess fee(?:s)?(?:\s|$|·)/i.test(String(f.label || "")) === mess)})).filter(r => r.fees.length);
        status.textContent = "";
        render();
      } catch (e) {
        if (alive() && rev === revision) status.textContent = e.message;
      }
    }
    const changed = async () => {
      if (!alive()) return;
      const saved = editor.value,
        filter = audience.value;
      composer.hidden = false;
      out.replaceChildren();
      const waiting = refresh();
      editor.value = saved;
      audience.value = filter;
      await waiting;
    };
    window.addEventListener("hc-contacts-changed", changed);
    d.addEventListener(
      "close",
      () => window.removeEventListener("hc-contacts-changed", changed),
      { once: true },
    );
    kind.onchange = refresh;
    audience.onchange = () => {
      selected.clear();
      render();
    };
    search.oninput = render;
    function review() {
      if (
        !editor.value.replaceAll("{name}", "").trim() ||
        editor.value.trim() === "Dear {name},"
      ) {
        status.textContent = "Enter your message first.";
        return;
      }
      queue = rows.filter((r) => selected.has(r.recipient));
      index = 0;
      composer.hidden = true;
      show();
    }
    function show() {
      const rev = ++revision;
      out.replaceChildren(back);
      status.textContent = "";
      if (index >= queue.length) {
        out.append(
          el(
            "p",
            "Queue reviewed. Manually confirmed: " +
              queue.filter((r) => r.sent).length +
              " of " +
              queue.length +
              ".",
          ),
        );
        return;
      }
      const r = queue[index];
      const message = [
        kind.value.startsWith("mess_") ? "Majilis Hostel Cloud | Mess Fee Reminder" : "Majilis Hostel Cloud",
        editor.value
          .trim()
          .replaceAll("{name}", () => r.display_name || "Resident"),
        ...r.fees.map(
          (f) =>
            f.student +
            " · " +
            f.label +
            " · " +
            money(f.balance) +
            " · Due " +
            f.due,
        ),
        ...(r.fees.length ? ["Total outstanding: " + money(total(r))] : []),
      ].join("\n");
      const text = el("pre", message);
      const confirmSent = button("Confirm sent", async () => {
        if (!confirm("Did you send this message in WhatsApp?")) return;
        confirmSent.disabled = true;
        try {
          await rpc("hc_v7_wa_sent", { p_id: r.key });
          if (!alive() || revision !== rev) return;
          r.sent = true;
          r.last_sent = new Date().toISOString();
          selected.delete(r.recipient);
          render();
          index++;
          show();
        } catch (e) {
          if (alive() && revision === rev) {
            confirmSent.disabled = false;
            status.textContent = e.message;
          }
        }
      });
      confirmSent.disabled = true;
      const prepare = button("Verify & prepare", async () => {
        prepare.disabled = true;
        try {
          const key = await rpc("hc_v7_wa_prepare", {
            p_kind: kind.value.replace(/^mess_/, ""),
            p_user: r.recipient,
            p_phone: r.phone,
            p_fees: r.fees,
          });
          if (!alive() || revision !== rev) return;
          r.key = key;
          const link = el("a", "Open WhatsApp");
          link.href =
            "https://wa.me/" +
            r.phone.slice(1) +
            "?text=" +
            encodeURIComponent(message);
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.onclick = () => {
            confirmSent.disabled = false;
            status.textContent =
              "WhatsApp link opened. Delivery is unverified.";
          };

          const privateCopy = button("Copy private message", async () => {
            if (!alive() || revision !== rev) return;
            try {
              await navigator.clipboard.writeText(message);
              if (alive() && revision === rev) {
                confirmSent.disabled = false;
                status.textContent =
                  "Private copy for " +
                  r.display_name +
                  " only. Check the number before pasting.";
              }
            } catch {
              status.textContent = "Clipboard unavailable. Use Open WhatsApp.";
            }
          });
          prepare.replaceWith(link, privateCopy);
        } catch (e) {
          if (alive() && revision === rev) {
            status.textContent = e.message;
            prepare.disabled = false;
          }
        }
      });
      out.append(
        el("h3", index + 1 + " / " + queue.length + " · " + r.display_name),
        el("p", r.audience + " · " + r.phone),
        text,
        prepare,
        confirmSent,
        button("Skip", () => {
          index++;
          show();
        }),
      );
    }
    await refresh();
  }
  open.onclick = load;
  setInterval(() => {
    panel.hidden = !active();
    if (!active() && d.open) reset();
  }, 500);
  db.auth.onAuthStateChange(() => setTimeout(reset, 0));
})();
