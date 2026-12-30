(() => {
  const centre = document.querySelector(".hc-centre"),
    db = window.hcClient;
  if (!centre || !db) return;
  function el(tag, txt, cls) {
    const e = document.createElement(tag);
    if (txt != null) e.textContent = txt;
    if (cls) e.className = cls;
    return e;
  }
  const launch = el("button", "Reminder settings", "hc14-start"),
    dialog = el("dialog", null, "hc14");
  centre.querySelector("h2").after(launch);
  document.body.append(dialog);
  dialog.setAttribute("aria-label", "Automatic reminders");
  const active = () =>
    !centre.hidden && document.body.dataset.hcDashboardRole === "admin";
  new MutationObserver(() => {
    if (!active()) dialog.close();
  }).observe(centre, { attributes: true, attributeFilter: ["hidden"] });
  db.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT" || e === "SIGNED_IN") dialog.close();
  });
  let epoch = 0;
  dialog.onclose = () => {
    if (!dialog.open) {
      epoch++;
      dialog.replaceChildren();
    }
  };
  const keys = ["student", "parent", "inbox", "push", "email"],
    labels = ["Student", "Parent", "Inbox", "Push", "Email"];
  launch.onclick = async () => {
    if (!active()) return;
    const session = ++epoch;
    const header = el("header"),
      close = el("button", "Close"),
      main = el("main"),
      footer = el("footer"),
      status = el("span", "Loading rules…"),
      save = el("button", "Save rules"),
      test = el("button", "Test my email"),
      reload = el("button", "Reload");
    status.setAttribute("role", "status");
    header.append(el("h2", "Automatic reminders"), close);
    footer.append(status, reload, test, save);
    dialog.replaceChildren(header, main, footer);
    dialog.showModal();
    close.onclick = () => dialog.close();
    let model,
      changed = false;
    const valid = () => dialog.open && active() && epoch === session;
    const fields = [];
    function input(obj, key, type, label) {
      const x = el("input");
      x.type = type;
      x.setAttribute("aria-label", label);
      if (type === "checkbox") x.checked = obj[key];
      else x.value = key === "day" ? Math.abs(obj[key]) : obj[key];
      x.oninput = () => {
        obj[key] =
          type === "checkbox"
            ? x.checked
            : type === "number"
              ? Number(x.value) * (key === "day" && obj.day < 0 ? -1 : 1)
              : x.value;
        changed = true;
        status.textContent = "Unsaved changes";
      };
      fields.push(x);
      return x;
    }
    function draw() {
      fields.length = 0;
      main.replaceChildren();
      const s = model.settings;
      const grid = el("div", null, "hc14-grid");
      for (const [key, type, label] of [
        ["enabled", "checkbox", "Scheduled fee reminders"],
        ["time", "time", "Run from · IST"],
        ["email", "checkbox", "Enable Brevo email"],
        ["limit", "number", "Email cap per 24 hours"],
      ]) {
        const wrap = el("label", label),
          x = input(s, key, type, label);
        if (type === "number") {
          x.min = 1;
          x.max = 300;
        }
        wrap.append(x);
        grid.append(wrap);
      }
      main.append(
        grid,
        el(
          "p",
          "The schedule runs every five minutes after the selected time. Turning it off keeps the first overdue alert and event updates active. Email requires server setup and confirmed addresses.",
        ),
      );
      const metrics = el(
        "div",
        model.used +
          " / " +
          s.limit +
          " email attempts in 24 hours · " +
          model.waiting +
          " waiting",
        "hc14-meter",
      );
      main.append(
        metrics,
        el("h3", "Recipients and channels"),
        el(
          "p",
          "Choose the audience and delivery channels for each event. Parent alerts require a verified link. Manual broadcasts and WhatsApp stay separate.",
        ),
      );
      const bar = el("div", null, "hc14-row hc14-head");
      bar.append(el("strong", "Event"), ...labels.map((l) => el("strong", l)));
      main.append(bar);
      for (const event of model.events) {
        const rule = s.rules[event.code],
          row = el("div", null, "hc14-row"),
          name = el("strong");
        if ([2, 3, 4, 7, 8].includes(event.pos)) {
          const day = input(rule, "day", "number", event.code + " days");
          day.min = event.pos < 5 ? 1 : 2;
          day.max = 90;
          name.append(
            day,
            document.createTextNode(
              event.pos < 5 ? " days before" : " days overdue",
            ),
          );
        } else name.textContent = event.title;
        row.append(name);
        keys.forEach((key, i) => {
          const l = el("label");
          l.append(
            input(rule, key, "checkbox", event.code + " " + labels[i]),
            el("small", labels[i]),
          );
          row.append(l);
        });
        main.append(row);
      }
      main.append(
        el("h3", "Recent email activity"),
        el(
          "p",
          "Test sends to your confirmed Master email even when automatic email is off. Reload to check results. Accepted means Brevo received the request.",
        ),
      );
      for (const x of model.recent)
        main.append(
          el(
            "p",
            new Date(x.created).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            }) +
              " IST · " +
              x.code +
              " · " +
              x.state +
              (x.reason ? " · " + x.reason : ""),
            "hc14-log",
          ),
        );
    }
    async function call(kind) {
      if (
        kind !== "save" &&
        changed &&
        !confirm("Discard unsaved rule changes?")
      )
        return;
      if (kind === "save" && fields.some((x) => !x.reportValidity())) return;
      const controls = [save, test, reload, ...fields];
      controls.forEach((x) => (x.disabled = true));
      try {
        const { data, error } = await db.rpc(
          "hc14_settings",
          kind === "save"
            ? { p_save: model.settings, p_revision: model.revision }
            : kind === "test"
              ? { p_test: true }
              : {},
        );
        if (!valid()) return;
        if (error) throw error;
        model = data;
        draw();
        changed = false;
        status.textContent =
          kind === "test"
            ? "Test queued. Check activity in one minute."
            : kind === "save"
              ? "Rules saved."
              : "Rules loaded.";
      } catch (e) {
        if (valid()) status.textContent = e.message;
      } finally {
        controls.forEach((x) => (x.disabled = false));
        test.disabled = save.disabled = !model;
      }
    }
    test.onclick = () => call("test");
    reload.onclick = () => call("load");
    save.onclick = () => call("save");
    await call("load");
  };
})();
