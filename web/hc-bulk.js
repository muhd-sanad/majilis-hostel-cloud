(() => {
  const db = window.hcClient,
    dash = document.getElementById("dashboard"),
    group = dash?.querySelector(".hc-services");
  if (!db || !group) return;
  const make = (tag, text) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const panel = make("section");
  panel.className = "hc-service hc-bulk";
  panel.hidden = true;
  panel.innerHTML =
    '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 10v5h4l13 5V4L7 10H3Zm4 0v5l2 6H6l-2-6"/></svg><h3>Smart Fee Reminder Centre</h3><p>Inbox · Firebase · Email · WhatsApp</p>';
  const launch = make("button", "Review recipients");
  panel.append(launch);

  const centre = make("section");
  centre.className = "hc-centre";
  centre.append(
    make("h2", "Broadcast Centre"),
    panel,
    group.querySelector(".hc-reminders"),
  );
  group.prepend(centre);
  const dialog = make("dialog");
  dialog.className = "hc-sheet hc-whatsapp hc-broadcast";
  dialog.setAttribute("aria-label", "Smart Fee Reminder Centre");
  document.body.append(dialog);
  let epoch = 0;
  const active = () =>
    dash.classList.contains("active") &&
    document.body.dataset.hcDashboardRole === "admin";
  function sync() {
    centre.hidden = panel.hidden = !active();
    if (!active() && dialog.open) dialog.close();
  }
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  new MutationObserver(sync).observe(dash, {
    attributes: true,
    attributeFilter: ["class"],
  });
  sync();
  dialog.onclose = () => {
    if (!dialog.open) {
      epoch++;

      dialog.replaceChildren();
    }
  };
  db.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT" || e === "SIGNED_IN") dialog.close();
  });
  function select(label, choices) {
    const e = make("select");
    e.setAttribute("aria-label", label);
    for (const [k, v] of choices) e.append(new Option(v, k));
    return e;
  }
  launch.onclick = () => {
    if (!active()) return;
    const session = ++epoch;
    const valid = () => epoch === session && dialog.open && active();
    const mode = select("Notification type", [
      ["pending", "Pending fee reminders"],
      ["overdue", "Overdue fees only"],
      ["announcement", "Custom announcement"],
    ]);
    const audience = select("Audience", [
      ["all", "Students and parents"],
      ["student", "Students only"],
      ["parent", "Parents only"],
    ]);
    const close = make("button", "Close");
    close.onclick = () => dialog.close();
    const title = make("input"),
      body = make("textarea"),
      search = make("input");
    title.maxLength = 100;
    title.placeholder = "Announcement title";
    body.rows = 4;
    body.placeholder = "Write your announcement";
    body.maxLength = 1000;
    search.type = "search";
    search.placeholder = "Find a student or parent";
    for (const field of [title, body, search])
      field.setAttribute("aria-label", field.placeholder);
    const fields = make("div");

    const presets = select("Notice template", [
      ["Custom", "Custom"],
      ["General", "General announcement"],
      ["Holiday", "Holiday notice"],
      ["Emergency", "Emergency alert"],
    ]);
    const texts = {
      Custom: "",
      General: "Please check the hostel notice board for the latest update.",
      Holiday: "The hostel will be closed from [date] to [date].",
      Emergency: "Please follow staff instructions and proceed to [location].",
    };
    presets.onchange = () => {
      title.value =
        presets.value === "Custom" ? "" : presets.selectedOptions[0].text;
      body.value = texts[presets.value];
      change();
    };
    const copy = make("button", "Copy Broadcast Message");
    copy.className = "hc-copy";
    const preview = make("pre");
    copy.onclick = async () => {
      if (fields.hidden || copy.disabled) return;
      try {
        await navigator.clipboard.writeText(preview.textContent);
        if (valid())
          status.textContent =
            "Copied. Choose a WhatsApp broadcast list and paste the notice. No recipients were copied.";
      } catch {
        status.textContent =
          "Clipboard unavailable. Select and copy the preview manually.";
      }
    };
    fields.append(
      presets,
      title,
      body,
      preview,
      copy,
      make(
        "p",
        "Shared notice only. Leave out personal details. Choose your WhatsApp audience separately.",
      ),
    );
    const help = make("p"),
      summary = make("strong"),
      list = make("div"),
      status = make("p"),
      pick = make("button", "Select visible"),
      clear = make("button", "Clear selection"),
      send = make("button"),
      refresh = make("button", "Refresh list");
    list.className = "wa-list";
    status.setAttribute("role", "status");
    send.className = "bulk-send";
    const share = make("section"),
      note = make("p"),
      result = make("p"),
      copyLink = make("button", "Copy WhatsApp reminder");
    share.className = "hc-smart-share";
    copyLink.className = "hc-copy";
    result.setAttribute("role", "status");
    const secure = location.protocol === "https:";
    const url = new URL("/?view=fees#dashboard", location.origin);
    share.append(
      make("strong", "WhatsApp broadcast"),
      note,
      copyLink,
      make(
        "small",
        "Copy the secure link and choose recipients in WhatsApp. Sign-in required.",
      ),
      result,
    );

    const exports13 = make("div"),
      hint13 = make(
        "small",
        "Only selected accounts with a current balance and unique verified WhatsApp number are exported. Keep files private and delete them after import.",
      );
    for (const format of ["VCF", "CSV"]) {
      const save = make("button", "Export " + format);
      save.onclick = async () => {
        if (!valid() || share.hidden || busy) return;
        if (!chosen.size) {
          result.textContent = "Select fee recipients first.";
          return;
        }
        const kind = mode.value,
          original = new Set(chosen),
          v = rev;
        save.disabled = true;
        try {
          const { data, error } = await db.rpc("hc_v7_wa_targets", {
            p_kind: kind,
          });
          if (error) throw error;
          if (
            !valid() ||
            v !== rev ||
            share.hidden ||
            busy ||
            original.size !== chosen.size ||
            [...original].some((id) => !chosen.has(id))
          )
            return;
          const phones = [
            ...new Set(
              data
                .filter(
                  (x) =>
                    original.has(x.recipient) &&
                    x.fees?.length &&
                    /^\+[1-9]\d{7,14}$/.test(x.phone),
                )
                .map((x) => x.phone),
            ),
          ];
          result.textContent =
            phones.length +
            " verified contacts · " +
            (original.size - phones.length) +
            " excluded.";
          if (
            !phones.length ||
            !confirm(
              "Download " +
                phones.length +
                " private contacts? Import only on an authorized device.",
            )
          )
            return;
          const stamp = new Date()
            .toISOString()
            .replace(/\D/g, "")
            .slice(0, 12);
          const vcf = format === "VCF";
          const records = phones.map((phone, i) => {
            const name = "HC-" + stamp + "-" + String(i + 1).padStart(3, "0");
            return vcf
              ? [
                  "BEGIN:VCARD",
                  "VERSION:3.0",
                  "N:" + name + ";;;;",
                  "FN:" + name,
                  "TEL;TYPE=CELL:" + phone,
                  "END:VCARD",
                ].join("\r\n")
              : name + "," + phone.slice(1);
          });
          if (!vcf) records.unshift("Name,Phone with country code");
          const a = make("a");
          a.download = "HC-" + stamp + "." + format.toLowerCase();
          a.href = URL.createObjectURL(
            new Blob([records.join("\r\n") + "\r\n"], {
              type: vcf ? "text/vcard" : "text/csv",
            }),
          );
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        } catch (e) {
          result.textContent = e.message;
        } finally {
          save.disabled = false;
        }
      };
      exports13.append(save);
    }
    share.insertBefore(exports13, result);
    share.insertBefore(hint13, result);
    copyLink.onclick = async () => {
      if (!valid() || share.hidden || !secure) return;
      try {
        await navigator.clipboard.writeText(note.textContent);
        result.textContent =
          "Copied. Paste into WhatsApp and review your list before sending.";
      } catch {
        result.textContent =
          "Select the reminder text above and copy it manually.";
      }
    };
    const head = make("div"),
      compose = make("div"),
      choose = make("div"),
      actions = make("div");
    head.className = "top16";
    head.append(make("h2", "Smart Fee Reminder Centre"), refresh, close);
    compose.className = choose.className = "step16";
    actions.className = "send16";
    compose.append(
      make("h3", "Message & audience"),
      mode,
      audience,
      help,
      fields,
    );
    choose.append(make("h3", "Recipients"), search, pick, clear, list);
    actions.append(summary, send, status);
    dialog.replaceChildren(head, compose, choose, actions, share);
    dialog.showModal();
    let rows = [],
      chosen = new Set(),
      rev = 0,
      busy = false,
      key = null;
    const visible = () =>
      rows.filter(
        (r) =>
          (audience.value === "all" || r.role === audience.value) &&
          [r.name, r.students]
            .join(" ")
            .toLowerCase()
            .includes(search.value.trim().toLowerCase()),
      );
    function update() {
      const students = rows.filter(
        (r) => r.role === "student" && chosen.has(r.id),
      ).length;
      summary.textContent =
        students +
        (students === 1 ? " student · " : " students · ") +
        (chosen.size - students) +
        (chosen.size - students === 1
          ? " parent selected"
          : " parents selected");
      const hidden =
        chosen.size - visible().filter((r) => chosen.has(r.id)).length;
      if (hidden)
        summary.textContent += " · " + hidden + " selected outside this search";
      copyLink.disabled = !secure || busy;
      send.textContent =
        (mode.value === "announcement"
          ? "Send announcement to "
          : "Send reminders to ") + chosen.size;
      preview.textContent = fields.hidden
        ? ""
        : [title.value.trim(), body.value.trim()].join("\n\n").trim();
      copy.disabled =
        busy ||
        fields.hidden ||
        !title.value.trim() ||
        !body.value.trim() ||
        /\[(date|location)\]/i.test(body.value);
      send.disabled =
        busy ||
        !chosen.size ||
        (mode.value === "announcement" && copy.disabled);
    }
    function change() {
      key = null;
      status.textContent = "";
      update();
    }
    function render() {
      list.replaceChildren();
      const matches = visible();
      if (!matches.length) list.append(make("p", "No matching recipients."));
      for (const r of matches) {
        const l = make("label"),
          check = make("input"),
          info = make("div");
        check.type = "checkbox";
        check.checked = chosen.has(r.id);
        check.onchange = () => {
          check.checked ? chosen.add(r.id) : chosen.delete(r.id);
          change();
        };
        info.append(
          make("strong", (r.name || "Account") + " · " + r.role),
          make(
            "small",
            r.students +
              (r.balance != null
                ? " · ₹" +
                  Number(r.balance).toLocaleString("en-IN") +
                  " · Earliest due " +
                  r.due
                : ""),
          ),
        );
        l.append(check, info);
        list.append(l);
      }
      update();
    }
    async function load() {
      const v = ++rev;
      key = null;
      rows = [];
      chosen.clear();
      search.value = "";
      list.replaceChildren();
      fields.hidden = mode.value !== "announcement";

      share.hidden = !fields.hidden;
      result.textContent = "";
      note.textContent = secure
        ? "Majilis Hostel Cloud • Fee reminder\nPlease sign in to check your " +
          (mode.value === "overdue" ? "overdue" : "pending") +
          " hostel fees and payment details. If already paid, please disregard this reminder.\n" +
          url.href
        : "Open the hosted site over HTTPS to create the login link.";
      update();
      help.textContent = fields.hidden
        ? "" +
          (mode.value === "overdue"
            ? "Overdue balances only (India time)."
            : "Includes all unpaid fees, even before the due date.") +
          " One reminder per matching fee. Pending uses New fee rules. Overdue uses First overdue rules. WhatsApp may incur charges."
        : "Announcements follow your notification settings. Use general information only. WhatsApp may incur charges.";
      status.textContent = "Checking accounts…";
      try {
        const { data, error } = await db.rpc("hc_v7_bulk_targets", {
          p_kind: mode.value,
        });
        if (!valid() || v !== rev) return;
        if (error) throw error;
        rows = data;
        if (fields.hidden) chosen = new Set(visible().map((r) => r.id));
        status.textContent = "";
        render();
      } catch (e) {
        if (valid() && v === rev) status.textContent = e.message;
      }
    }
    mode.onchange = audience.onchange = refresh.onclick = load;
    search.oninput = render;
    title.oninput = body.oninput = change;
    pick.onclick = () => {
      visible().forEach((r) => chosen.add(r.id));
      change();
      render();
    };
    clear.onclick = () => {
      chosen.clear();
      change();
      render();
    };
    send.onclick = async () => {
      if (busy || !valid() || !chosen.size) return;
      if (
        !confirm(
          "Send to " +
            chosen.size +
            " selected accounts using enabled channels? " +
            (mode.value === "announcement"
              ? "Announcement rules apply."
              : "One message per matching fee. " +
                (mode.value === "pending" ? "New fee" : "First overdue") +
                " rules apply.") +
            " WhatsApp charges may apply.",
        )
      )
        return;
      busy = true;
      const controls = dialog.querySelectorAll("input,select,textarea,button");
      controls.forEach((c) => (c.disabled = true));
      status.textContent = "Saving notifications…";
      try {
        key ??= crypto.randomUUID();
        const { data, error } = await db.rpc("hc23_send", {
          p_request: key,
          p_kind: mode.value,
          p_ids: [...chosen],
          p_title: title.value.trim(),
          p_body: body.value.trim(),
        });
        if (!valid()) return;
        if (error) throw error;
        chosen.clear();
        key = null;
        search.value = "";
        status.textContent =
          data.inboxes +
          " inbox records saved · " +
          data.queued +
          " Firebase jobs queued · " +
          data.skipped +
          " no longer eligible. " +
          (mode.value === "announcement"
            ? "External channels follow Notification settings."
            : data.emails +
              " email and " +
              data.phones +
              " WhatsApp jobs queued. Delivery is not confirmed.");
        render();
      } catch (e) {
        if (valid())
          status.textContent =
            e.message +
            " Retry without changing the selection to avoid duplicates.";
      } finally {
        busy = false;
        controls.forEach((c) => (c.disabled = false));
        update();
      }
    };
    dialog.oncancel = (e) => {
      if (busy) e.preventDefault();
    };
    load();
  };
})();
