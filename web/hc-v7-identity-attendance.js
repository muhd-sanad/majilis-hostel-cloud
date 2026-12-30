/* RC2 candidate. No public QR resolver or external QR image service. */
(() => {
  const db = window.hcClient,
    dash = document.querySelector("#dashboard"),
    host = dash?.querySelector(".reading");
  if (!db || !host) return;
  const E = (t, txt) => {
    const e = document.createElement(t);
    if (txt !== undefined) e.textContent = txt;
    return e;
  };

  function portrait(src) {
    const img = E("img");
    img.width = 72;
    img.height = 84;
    img.style.cssText = "border-radius:14px;object-fit:cover";
    img.alt = "Verified record photo";
    img.src = src;
    return img;
  }
  const rpc = async (n, a = {}) => {
    const r = await db.rpc(n, a);
    if (r.error) throw Error(r.error.message);
    return r.data;
  };
  const btn = (text, fn) => {
    const b = E("button", text);
    b.type = "button";
    b.className = text.startsWith("×") ? "secondary remove15" : "secondary";
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        await fn();
      } catch (err) {
        notice.textContent = err.message || String(err);
        if (dialog.open) {
          let e = dialog.querySelector(".hc-v7-dialog-error");
          if (!e) {
            e = E("p");
            e.className = "hc-v7-dialog-error";
            e.setAttribute("role", "alert");
            dialog.prepend(e);
          }
          e.textContent = notice.textContent;
        }
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  const card = E("section");
  card.className = "hc-id-panel panel";
  card.hidden = true;
  host.insertBefore(
    card,
    document.querySelector("#dashboard-message").nextSibling,
  );
  const workspace = E("section");
  workspace.id = "hc-v7-attendance-workspace";
  workspace.className = "panel hc-v7-workspace";
  workspace.hidden = true;
  card.after(workspace);
  const title = E("h3", "Attendance Management"),
    captext = E("p"),
    notice = E("p");
  notice.setAttribute("role", "status");
  workspace.append(title, captext, notice);
  const controls = E("div");
  controls.className = "hc-v7-controls";
  workspace.append(controls);
  const dialog = E("dialog");
  dialog.className = "hc-v7-dialog";
  document.body.append(dialog);
  const qrDialog = E("dialog");
  qrDialog.className = "hc-v7-dialog hc-qr-large";
  document.body.append(qrDialog);
  let cap = {},
    generation = 0,
    scanner = null,
    sessionRole = "",
    mode = "",
    busy = false,
    cardReady = false,
    pendingRefresh = false,
    identityBusy = false;
  const role = () =>
    document.body.dataset.hcDashboardRole ||
    {
      Master: "admin",
      Admin: "admin",
      Matter: "warden",
      Warden: "warden",
      Student: "student",
      Principal: "principal",
    }[document.querySelector("#dashboard-title")?.textContent?.split(" ")[0]] ||
    "";
  const active = () =>
    dash.classList.contains("active") &&
    ["admin", "warden", "student", "principal"].includes(role());
  const student = () => role() === "student";
  async function stop() {
    const old = scanner;
    scanner = null;

    if (old) {
      try {
        await old.stop();
      } catch {}
      try {
        old.clear();
      } catch {}
    }
  }
  function reset() {
    generation++;
    stop();
    if (dialog.open) dialog.close();
    if (qrDialog.open) qrDialog.close();
    card.replaceChildren();
    card.hidden = true;
    workspace.hidden = true;
    controls.replaceChildren();
    cap = {};
    sessionRole = "";
    notice.textContent = "";
    cardReady = false;
    document.querySelector("#hc-qr-launch")?.remove();
    document.querySelector("#hc-power-launch")?.remove();
  }
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    mode = "";
    stop();
    dialog.replaceChildren();
  });
  qrDialog.addEventListener("close", () => qrDialog.replaceChildren());
  function startDialog(name) {
    stop();
    dialog.replaceChildren();
    dialog.classList.remove("hc-scan", "access17", "shared17");
    dialog.removeAttribute("aria-label");
    mode = name;
    dialog.append(
      E("h2", name),
      btn(name === "Scan QR Attendance" ? "Back" : "Close", () =>
        dialog.close(),
      ),
    );
    if (!dialog.open) dialog.showModal();
  }
  async function renderCard(g) {
    if (!student()) return;
    const row = (await rpc("hc_v7_my_identity"))?.[0];
    if (g !== generation || !active() || !student()) return;
    card.replaceChildren();
    card.hidden = false;
    const top = E("div");
    top.className = "hc-id-top";
    const logo = E("img");
    logo.src = "icons/icon-192.png";
    logo.alt = "Majilis Hostel Cloud";
    top.append(
      logo,
      E("div", "MAJILIS HOSTEL CLOUD • DIGITAL STUDENT IDENTITY"),
    );
    card.append(top);
    if (!row) {
      card.append(
        E(
          "p",
          "Digital identity unavailable. Contact management to verify your student record.",
        ),
      );
      return;
    }
    const details = E("div");
    details.className = "hc-id-content";
    const info = E("div");
    info.append(
      E("h2", row.full_name),
      E("p", "Admission: " + (row.admission_number || "—")),
      E(
        "p",
        "Course: " +
          (row.course || "—") +
          " · Year: " +
          (row.academic_year || "—"),
      ),
      E("p", "Room: " + (row.room_number || "—")),
      E("strong", row.enabled ? "Verified student" : "Credential disabled"),
    );

    if (row.directory_id)
      rpc("hc13_profile", { p_id: row.directory_id })
        .then((x) => {
          if (!info.isConnected || !x) return;
          if (x.photo) info.prepend(portrait(x.photo));
          if (x.programme) info.append(E("p", x.programme));
        })
        .catch(() => {});
    details.append(info);
    card.append(details);
    if (row.enabled) {
      const token = "hc-id:" + row.token;
      const canvas = E("canvas");
      canvas.setAttribute("aria-label", "Unique student QR identity");
      await HCQRCode.toCanvas(canvas, token, {
        width: 220,
        margin: 4,
        errorCorrectionLevel: "M",
      });
      if (g !== generation) return;
      const enlarge = btn("", async () => {
        if (g !== generation) return;
        qrDialog.replaceChildren(
          E("h2", "Digital Student Identity"),
          E("p", row.full_name),
          btn("Close", () => qrDialog.close()),
        );
        const large = E("canvas");
        await HCQRCode.toCanvas(large, token, {
          width: 480,
          margin: 4,
          errorCorrectionLevel: "M",
        });
        qrDialog.append(large);
        qrDialog.showModal();
      });
      enlarge.setAttribute("aria-label", "Enlarge student QR code");
      enlarge.className = "hc-id-qr";
      enlarge.append(canvas, E("span", "Tap to enlarge"));
      details.append(enlarge);
    }
  }
  function displayCaps() {
    controls.replaceChildren();
    const allowed =
      cap.scan ||
      cap.manual ||
      cap.progress ||
      cap.search ||
      cap.delegate ||
      cap.master;
    workspace.hidden = !active() || !(allowed || student());
    const assignments = Array.isArray(cap.assignments) ? cap.assignments : [];
    title.textContent =
      student() && assignments.length
        ? "Attendance Representative · Active"
        : "Attendance Management";
    captext.textContent = cap.staff
      ? "Shared register · staff access"
      : assignments.length
        ? assignments
            .map(
              (a) =>
                (a.permissions || []).join(", ") +
                " · " +
                a.scope_type +
                " " +
                (a.scope_values || []).join(", ") +
                " · expires " +
                new Date(a.expires_at).toLocaleString(),
            )
            .join(" | ")
        : "No active attendance assignment. If you just received an assignment notification, refresh access.";
    controls.classList.add("take15");
    if (cap.scan) controls.append(btn("Scan QR Attendance", openScanner));
    if (cap.master || (cap.staff && /^Master/.test(role()))) {
      controls.append(
        btn("Manual attendance", async () => {
          const daily = document.getElementById("hc-daily-launch");
          if (
            daily &&
            !document.getElementById("stage3")?.hidden &&
            active() &&
            cap.staff
          )
            daily.click();
          else await openRegister();
        }),
        btn("Shared register", openRegister),
      );
    } else if (cap.manual || cap.progress || cap.search || cap.staff)
      controls.append(
        btn(
          cap.staff || cap.manual ? "Manual attendance" : "Attendance progress",
          openRegister,
        ),
      );
    const refreshButton = btn("Refresh access", () => refresh(true));
    refreshButton.classList.add("access16");
    controls.append(refreshButton);
    if (cap.delegate) controls.append(btn("Attendance access", openManage));
    if (cap.master)
      controls.append(btn("Digital Identity Management", openIdentities));
    const modal = document.querySelector(
      "#hc-attendance-modal .hc-attendance-modal-header",
    );
    if (modal) {
      modal.querySelector("#hc-qr-launch")?.remove();
      modal.querySelector("#hc-power-launch")?.remove();
      if (cap.scan) {
        const b = btn("Scan QR Attendance", openScanner);
        b.id = "hc-qr-launch";
        b.title = "Scan QR Attendance";
        b.setAttribute("aria-label", b.title);
        modal.append(b);
      }
      if (cap.delegate) {
        const b = btn("Attendance powers", openManage);
        b.id = "hc-power-launch";
        b.title = "Attendance powers";
        b.setAttribute("aria-label", b.title);
        modal.append(b);
      }
    }
  }
  async function refresh(force = false) {
    if (!active()) {
      if (sessionRole) reset();
      return;
    }
    if (busy) {
      pendingRefresh = pendingRefresh || force;
      return;
    }
    busy = true;
    const r = role();
    if (r !== sessionRole) {
      reset();
      sessionRole = r;
      force = true;
    }
    const g = generation;
    if (student()) {
      workspace.hidden = false;
      if (!cardReady) {
        card.hidden = false;
        card.textContent = "Loading digital student identity…";
      }
      if (!controls.children.length)
        controls.append(btn("Refresh Attendance Access", () => refresh(true)));
    }
    if (force) notice.textContent = "Checking current attendance permissions…";
    try {
      // Capabilities and card are independent: QR failures must not hide attendance controls.
      const result = await rpc("hc_v7_capabilities");
      if (g !== generation || !active() || role() !== r) return;
      const parsed =
        typeof result === "string"
          ? JSON.parse(result)
          : Array.isArray(result)
            ? result[0]
            : result;
      cap = parsed || {};
      if (mode === "Scan QR Attendance" && !cap.scan) {
        await stop();
        if (dialog.open) dialog.close();
        notice.textContent = "Attendance access expired or revoked.";
      } else if (
        mode === "Shared Attendance Register" &&
        !cap.manual &&
        !cap.progress &&
        !cap.search &&
        !cap.staff &&
        dialog.open
      )
        dialog.close();
      else
        notice.textContent =
          "Access checked " + new Date().toLocaleTimeString();
      displayCaps();
    } catch (e) {
      if (g === generation && active() && role() === r) {
        cap = {};
        await stop();
        if (dialog.open) dialog.close();
        displayCaps();
        workspace.hidden = false;
        captext.textContent =
          "Attendance permissions could not be checked. Access stays disabled until the server confirms it.";
        notice.textContent = "Server response: " + (e.message || String(e));
      }
    } finally {
      busy = false;
      if (pendingRefresh) {
        pendingRefresh = false;
        setTimeout(() => refresh(true), 0);
      }
    }
    if (
      g === generation &&
      student() &&
      active() &&
      !identityBusy &&
      (force || !cardReady)
    ) {
      identityBusy = true;
      try {
        await renderCard(g);
        if (g === generation) {
          cardReady = true;
        }
      } catch (e) {
        if (g === generation && student()) {
          card.hidden = false;
          card.replaceChildren(
            E("h3", "Digital Student Identity"),
            E("p", "Identity could not be loaded: " + (e.message || String(e))),
            btn("Retry Identity", () => refresh(true)),
          );
          cardReady = false;
        }
      } finally {
        identityBusy = false;
      }
    }
  }
  async function openScanner() {
    if (!cap.scan) return;
    startDialog("Scan QR Attendance");
    const title = dialog.querySelector("h2"),
      back = dialog.querySelector("button");
    const header = E("header"),
      steps = E("div"),
      status = E("p"),
      live = E("section"),
      area = E("div"),
      actions = E("div"),
      review = E("section");
    dialog.classList.add("hc-scan");
    header.append(back, E("strong", "Attendance"), E("span", "QR"));
    steps.className = "scan-steps";
    steps.append(E("span", "1   Scan"), E("span", "2   Confirm"));
    status.className = "scan-note";
    status.setAttribute("role", "status");
    area.id = "hc-qr-camera";
    actions.className = "scan-actions";
    review.className = "scan-review";
    review.hidden = true;
    const placeholder = E("div");
    placeholder.className = "scan-placeholder";
    placeholder.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M8 25V8h17m30 0h17v17m0 30v17H55m-30 0H8V55M6 40h68"/><path d="M21 21h9v9h-9zM50 21h9v9h-9zM21 50h9v9h-9zM50 50v9h9m0-9h1"/></svg>';
    placeholder.append(E("span", "Rear camera"));
    live.append(placeholder, area, actions);
    dialog.replaceChildren(header, steps, title, status, live, review);
    dialog.setAttribute("aria-label", "Scan QR Attendance");
    const active = () => dialog.open && live.isConnected && cap.scan;
    let running = false,
      reading = false,
      previous = "",
      lastSeen = 0;
    const start = btn("Start rear camera", startCamera);
    const halt = btn("Stop camera", async () => {
      await stop();
      if (active()) idle("Camera stopped.");
    });

    actions.append(start, halt);
    function stage(details) {
      review.hidden = !details;
      live.hidden = details;
      steps.children[0].classList.toggle("current", !details);
      steps.children[1].classList.toggle("current", details);
      title.textContent = details
        ? "Check student details"
        : "Scan QR Attendance";
      dialog.scrollTop = 0;
    }
    function idle(message) {
      running = false;
      reading = false;
      stage(false);
      review.replaceChildren();
      start.hidden = false;
      halt.hidden = true;
      placeholder.hidden = false;
      area.hidden = true;
      status.textContent = message;
    }
    idle("Start the camera and align the student’s QR code inside the frame.");
    async function startCamera() {
      await stop();
      if (!active()) return;
      if (!window.Html5Qrcode) {
        idle("Scanner unavailable. Reload and try again.");
        return;
      }
      placeholder.hidden = true;
      area.hidden = false;
      status.textContent = "Opening rear camera…";
      const local = new Html5Qrcode(area.id);
      scanner = local;
      try {
        await local.start(
          { facingMode: { exact: "environment" } },
          {
            fps: 12,
            qrbox: (w, h) => {
              const size = Math.min(230, Math.floor(Math.min(w, h) * 0.82));
              return { width: size, height: size };
            },
          },
          (code) => read(code, local),
          () => {},
        );
        if (!active() || scanner !== local) {
          try {
            await local.stop();
          } catch {}
          return;
        }
        running = true;
        start.hidden = true;
        halt.hidden = false;
        previous = "";
        status.textContent =
          "Ready to scan. Hold the QR code inside the frame.";
      } catch {
        if (scanner === local) {
          scanner = null;
          if (active())
            idle(
              "Rear camera unavailable. Allow camera access on a device with a rear camera, then try again.",
            );
        }
      }
    }
    async function read(code, local) {
      const valid = () => active() && running && scanner === local;
      if (!valid() || reading) return;
      const now = Date.now();
      if (code === previous && now - lastSeen < 1700) {
        lastSeen = now;
        return;
      }
      reading = true;
      previous = code;
      lastSeen = now;
      status.textContent = "Checking student ID…";
      let result;
      try {
        result = await rpc("hc_v7_qr_resolve", { p_token: code });
      } catch (e) {
        if (valid()) {
          status.textContent =
            e.message || "Lookup failed. Remove the code and retry.";
          previous = "";
          setTimeout(() => {
            if (valid()) reading = false;
          }, 1800);
        }
        return;
      }
      if (!valid()) return;
      const messages = {
        already_present: "Already marked present",
        on_leave: "On approved leave",
        finalized: "Attendance finalized",
        rate_limited: "Too many scans. Please wait one minute.",
        invalid: "Invalid student QR.",
        unavailable: "ID unavailable or outside your scope.",
      };
      if (
        !result?.directory_id ||
        !["eligible", "already_present", "on_leave", "finalized"].includes(
          result.status,
        )
      ) {
        status.textContent =
          messages[result?.status] || "Cannot use this code. Try another ID.";
        reading = false;
        lastSeen = Date.now();
        return;
      }
      try {
        local.pause(true);
      } catch {}
      stage(true);
      review.replaceChildren();
      const eligible =
        result.status === "eligible" && result.can_confirm === true;
      status.textContent = eligible
        ? "Verify the student before recording attendance."
        : messages[result.status] || "Your access allows scanning only.";
      const card = E("article"),
        name = result.full_name || "Student",
        initials = name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((v) => v[0])
          .join("")
          .toUpperCase();
      card.append(
        result.photo ? portrait(result.photo) : E("div", initials),
        E("h3", name),
        E("strong", messages[result.status] || "Not marked present"),
      );
      const fields = E("dl");
      for (const [label, value] of [
        ["Admission number", result.admission_number],
        ["Room", result.room_number],
        ["Course", result.course],
        ["Academic year", result.academic_year],
      ]) {
        const field = E("div");
        field.append(E("dt", label), E("dd", value || "—"));
        fields.append(field);
      }
      card.append(fields);
      review.append(card);
      async function next(message) {
        if (!valid()) return;
        review.replaceChildren();
        stage(false);
        status.textContent = message;
        lastSeen = Date.now();
        try {
          local.resume();
          reading = false;
        } catch {
          await stop();
          if (active()) idle(message + " Restart the camera to continue.");
        }
      }
      const skip = btn(eligible ? "Skip student" : "Scan next student", () =>
        next("Ready for the next student."),
      );
      if (eligible) {
        const confirm = btn("Confirm Present", async () => {
          if (!valid()) return;
          skip.disabled = true;
          confirm.textContent = "Saving…";
          status.textContent = "Recording attendance…";
          try {
            const recorded = await rpc("hc_v7_confirm_present", {
              p_directory: result.directory_id,
              p_token: code,
            });
            if (!["present", "already_present"].includes(recorded))
              throw Error("Attendance could not be verified.");
            document.dispatchEvent(new Event("hc-v7-register-changed"));
            if (!valid()) return;
            await next(
              recorded === "present"
                ? "Present recorded for " + name + ". Scan the next student."
                : "Already marked present. Scan the next student.",
            );
            navigator.vibrate?.(40);
          } catch (e) {
            if (valid()) {
              status.textContent =
                e.message || "Could not confirm. Retry or skip.";
              skip.disabled = false;
              confirm.textContent = "Confirm Present";
            }
          }
        });
        confirm.classList.add("scan-confirm");
        review.append(confirm);
      }
      review.append(skip);
    }
  }
  function download(name, rows) {
    const esc = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+\-@\t\r]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    const data = rows.map((r) => r.map(esc).join(",")).join("\r\n");
    const link = E("a");
    link.href = URL.createObjectURL(
      new Blob([data], { type: "text/csv;charset=utf-8" }),
    );
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  function field(label, el) {
    const wrap = E("label", label);
    wrap.append(el);
    return wrap;
  }
  async function openRegister() {
    startDialog("Shared Attendance Register");
    dialog.classList.add("shared17");
    const status = E("p", "Loading…");
    const search = E("input");
    search.placeholder = "Name, admission, year, course, room";
    const filter = E("select");
    for (const x of ["all", "present", "unmarked", "absent", "on_leave"]) {
      const o = E("option", x.replace("_", " "));
      o.value = x;
      filter.append(o);
    }
    const date = E("input");
    date.type = "date";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    date.value = ["year", "month", "day"]
      .map((k) => parts.find((x) => x.type === k).value)
      .join("-");
    const today17 = date.value;
    date.disabled = !cap.staff;
    const list = E("div"),
      summary = E("p");

    let rows = [],
      shown = [],
      version = 0;
    const filters = E("details");
    filters.className = "hc13-box";
    filters.append(E("summary", "Attendance filters"));
    const options13 = [];
    for (const [k, label] of Object.entries({
      academic_year: "Year",
      course: "Course",
      programme: "Programme",
      block: "Hostel block",
      room_number: "Room",
      method: "Method",
      ...(cap.staff ? { recorded_by: "Operator" } : {}),
    })) {
      const pick = E("select");
      pick.onchange = render;
      filters.append(field(label, pick));
      options13.push([k, pick, label]);
    }
    async function reload() {
      const v = ++version;
      const data = await rpc("hc13_activity", { p_date: date.value });
      if (v !== version || !list.isConnected) return;
      rows = data || [];
      for (const [k, pick, label] of options13) {
        const prev = pick.value;
        pick.replaceChildren(new Option("All · " + label, ""));
        const choices = new Map(
          rows
            .filter((x) => x[k])
            .map((x) => [
              x[k],
              k === "recorded_by"
                ? (x.operator || x[k]) + " · " + x[k].slice(-6)
                : x[k],
            ]),
        );
        if (prev && !choices.has(prev)) choices.set(prev, prev);
        for (const [id, name] of choices) pick.append(new Option(name, id));
        pick.value = prev;
      }

      if (mode !== "Shared Attendance Register") return;
      render();
      status.textContent =
        "Today’s marks are shared. Staff finalize the day in the daily register.";
    }
    function render() {
      list.replaceChildren();
      const count = (s) => rows.filter((r) => r.status === s).length;
      const q = search.value.trim().toLowerCase();
      shown = rows.filter(
        (r) =>
          options13.every(([k, pick]) => !pick.value || r[k] === pick.value) &&
          (filter.value === "all" || r.status === filter.value) &&
          [
            r.full_name,
            r.admission_number,
            r.academic_year,
            r.course,
            r.room_number,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
      const complete = rows.length
        ? Math.round((100 * (rows.length - count("unmarked"))) / rows.length)
        : 0;
      const bar = E("progress");
      bar.max = 100;
      bar.value = complete;
      bar.setAttribute("aria-label", "Register completion");
      summary.replaceChildren(
        E("strong", complete + "% complete"),
        E("span", shown.length + " shown of " + rows.length + " eligible"),
        bar,
      );
      for (const [label, n] of [
        ["Present", count("present")],
        ["Unmarked", count("unmarked")],
        ["On leave", count("on_leave")],
        ["Absent", count("absent")],
      ]) {
        const box = E("span", label);
        box.prepend(E("b", n + " "));
        summary.append(box);
      }
      summary.append(
        E(
          "small",
          "QR " +
            rows.filter((r) => r.method === "qr").length +
            " · Manual " +
            rows.filter((r) => r.method === "manual").length,
        ),
      );
      if (!shown.length) list.append(E("p", "No students match this view."));
      for (const r of shown) {
        const line = E("div");
        line.className = "hc-v7-row";
        if (cap.staff && r.recorded_by)
          line.append(
            E(
              "small",
              (r.delegated ? "Representative · " : "Staff · ") +
                (r.operator || r.recorded_by) +
                " · " +
                new Date(r.recorded_at).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                }) +
                " IST",
            ),
          );
        line.append(
          E("strong", r.full_name),
          E(
            "span",
            [
              r.admission_number,
              r.academic_year,
              r.room_number && "Room " + r.room_number,
              r.status.replace("_", " "),
              r.method?.toUpperCase(),
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        );
        line.dataset.state = r.status;
        if (
          date.value === today17 &&
          (cap.staff || cap.manual) &&
          r.status === "unmarked"
        )
          line.append(
            btn("Confirm Present", async () => {
              if (
                date.value !== today17 ||
                !confirm("Confirm present: " + r.full_name + "?")
              )
                return;
              await rpc("hc_v7_confirm_present", { p_directory: r.student_id });
              document.dispatchEvent(new Event("hc-v7-register-changed"));
              await reload();
            }),
          );
        list.append(line);
      }
    }
    search.oninput = render;
    filter.onchange = render;
    date.onchange = () => {
      rows = [];
      render();
      reload().catch((e) => (status.textContent = e.message));
    };
    const toolbar = E("div");
    toolbar.className = "tools17";
    toolbar.append(
      field("Date", date),
      field("Search", search),
      field("Status", filter),
    );
    const head = E("div");
    head.className = "top16";
    const reloadBtn = btn("Refresh shared register", reload);
    head.append(
      dialog.querySelector("h2"),
      reloadBtn,
      dialog.querySelector("button"),
    );
    list.className = "list17";
    summary.className = "progress17";
    dialog.append(head, status, toolbar, filters, summary, list);
    if (cap.staff)
      dialog.append(
        btn("Export attendance CSV", () =>
          download("attendance-" + date.value + ".csv", [
            [
              "Student",
              "Admission",
              "Year",
              "Room",
              "Status",
              "Method",
              "Recorded",
              "Operator ID",
              "Name",
              "Delegated",
              "Course",
              "Programme",
              "Block",
            ],
            ...shown.map((r) => [
              r.full_name,
              r.admission_number,
              r.academic_year,
              r.room_number,
              r.status,
              r.method,
              r.recorded_at,
              r.recorded_by,
              r.operator,
              r.delegated,
              r.course,
              r.programme,
              r.block,
            ]),
          ]),
        ),
      );

    let fetching = false;
    const timer = setInterval(async () => {
      if (!list.isConnected || !dialog.open) {
        clearInterval(timer);
        return;
      }
      if (document.hidden || fetching) return;
      fetching = true;
      try {
        await reload();
      } catch (e) {
        rows = [];
        render();
        status.textContent = e.message;
      } finally {
        fetching = false;
      }
    }, 12000);
    await reload();
  }
  async function openManage() {
    startDialog("Attendance Power Management");
    dialog.classList.add("access17");
    const head = E("div");
    head.className = "top16";
    head.append(dialog.querySelector("h2"), dialog.querySelector("button"));
    dialog.append(head);
    const status = E("p", "Loading verified identities…");
    dialog.append(status);
    const candidates = await rpc("hc_v7_delegate_candidates");
    if (mode !== "Attendance Power Management") return;
    const filter = E("input");
    filter.placeholder = "Search name / admission / year / room";
    const select = E("select");
    function options() {
      select.replaceChildren();
      for (const r of candidates.filter((r) =>
        Object.values(r)
          .join(" ")
          .toLowerCase()
          .includes(filter.value.toLowerCase()),
      )) {
        const o = E(
          "option",
          [
            r.full_name,
            r.admission_number,
            r.academic_year && "Year " + r.academic_year,
            r.room_number && "Room " + r.room_number,
          ]
            .filter(Boolean)
            .join(" · "),
        );
        o.value = r.user_id;
        select.append(o);
      }
    }
    filter.oninput = options;
    options();
    const checks = [
      "open",
      "scan",
      "confirm",
      "manual",
      "search",
      "progress",
    ].map((p) => {
      const c = E("input");
      c.type = "checkbox";
      c.checked = ["scan", "confirm", "progress"].includes(p);
      c.value = p;
      return c;
    });
    const scope = E("select");
    for (const x of ["all", "year", "course", "block", "room", "selected"]) {
      const o = E("option", x);
      o.value = x;
      scope.append(o);
    }
    const vals = E("input");
    vals.placeholder = "Exact comma-separated values";
    const selected = E("select");
    selected.multiple = true;
    selected.hidden = true;
    for (const r of candidates) {
      const o = E("option", r.full_name + " · " + r.admission_number);
      o.value = r.directory_id;
      selected.append(o);
    }
    scope.onchange = () => {
      selected.hidden = scope.value !== "selected";
      vals.hidden = ["all", "selected"].includes(scope.value);
    };
    scope.onchange();
    const duration = E("select");
    for (const [v, t] of [
      [30, "30 minutes"],
      [60, "1 hour"],
      [120, "2 hours"],
      [360, "6 hours"],
      [720, "12 hours"],
      [1440, "24 hours"],
      [0, "Custom expiry · IST"],
    ]) {
      const o = E("option", t);
      o.value = v;
      duration.append(o);
    }
    duration.value = "1440";
    const custom = E("input");
    custom.type = "datetime-local";
    custom.setAttribute("aria-label", "Expiry in India time");

    custom.hidden = true;
    duration.onchange = () => (custom.hidden = duration.value !== "0");

    let editing = null;
    const editInfo = E("p");
    const list = E("div");
    async function reload() {
      const rows = await rpc("hc_v7_assignments_list");
      const staff = cap.master ? await rpc("hc15_staff") : [];
      rows.sort(
        (a, b) => Number(b.status === "active") - Number(a.status === "active"),
      );
      list.replaceChildren();

      for (const person of staff || []) {
        const card = E("div");
        card.className = "hc-v7-row";
        card.append(
          E(
            "strong",
            person.name +
              " · " +
              (person.role === "admin" ? "Master" : "Matter"),
          ),
          E(
            "p",
            person.until
              ? "Ends " + new Date(person.until).toLocaleString()
              : "Permanent access",
          ),
        );
        if (person.role === "warden")
          card.append(
            btn("× Remove access", async () => {
              if (
                !confirm(
                  "Remove attendance, corrections and delegation from " +
                    person.name +
                    "? Existing student grants must be revoked separately.",
                )
              )
                return;
              await rpc("hc15_staff", { p_remove: person.id });
              await reload();
            }),
          );
        list.append(card);
      }
      for (const a of rows) {
        const r = E("div");
        r.className = "hc-v7-row";
        r.dataset.state = a.status;
        r.append(
          E("strong", a.full_name + " · " + a.admission_number),
          E(
            "p",
            a.status +
              " · " +
              a.scope_type +
              " " +
              a.scope_values.join(", ") +
              " · " +
              a.permissions.map((k) => names[k] || k).join(" · "),
          ),
          E(
            "p",
            "Expires " +
              new Date(a.expires_at).toLocaleString() +
              " · " +
              a.confirmations +
              " confirmations · Assigned by " +
              ((staff || []).find((p) => p.id === a.assigned_by)?.name ||
                a.assigned_by),
          ),
        );

        const time = E("small");
        r.append(time);
        const tick = () => {
          const mins = Math.max(
            0,
            Math.ceil((Date.parse(a.expires_at) - Date.now()) / 60000),
          );
          time.textContent =
            "Started " +
            new Date(a.starts_at).toLocaleString() +
            (a.status === "active"
              ? " · " +
                (mins
                  ? Math.floor(mins / 60) +
                    " h " +
                    (mins % 60) +
                    " min remaining"
                  : "Expired")
              : "");
        };
        tick();
        if (a.status === "active") {
          const clock = setInterval(() => {
            if (!time.isConnected) clearInterval(clock);
            else tick();
          }, 15000);
          r.append(
            btn("Edit assignment", () => {
              editor.open = true;
              editing = a;
              filter.value = "";
              options();
              select.value =
                a.user_id ||
                a.representative_id ||
                candidates.find(
                  (c) =>
                    c.admission_number &&
                    c.admission_number === a.admission_number,
                )?.user_id ||
                "";
              select.disabled = filter.disabled = true;
              editInfo.textContent =
                "Editing " +
                a.full_name +
                " · " +
                a.admission_number +
                ". Duration starts again when saved.";
              for (const c of checks)
                c.checked = a.permissions.includes(c.value);
              scope.value = a.scope_type;
              scope.onchange();
              vals.value = a.scope_values.join(", ");
              for (const o of selected.options)
                o.selected = a.scope_values.includes(o.value);
              duration.value = "0";
              duration.onchange();
              custom.value = new Date(Date.parse(a.expires_at) + 19800000)
                .toISOString()
                .slice(0, 16);
              dialog.scrollTop = 0;
            }),
          );
        }
        if (a.status === "active")
          r.append(
            btn("× Remove access", async () => {
              if (confirm("Revoke this assignment?"))
                await rpc("hc_v7_assignment_revoke", { p_assignment: a.id });
              await reload();
            }),
          );
        list.append(r);
      }
    }
    const editor = E("details");
    editor.className = "hc13-box editor17";
    list.className = "list17";
    const who = E("div"),
      rights = E("div"),
      limits = E("div");
    who.className = limits.className = "pair17";
    rights.className = "rights17";
    const names = {
      open: "Open camera",
      scan: "Scan QR",
      confirm: "Confirm presence",
      manual: "Manual entry",
      search: "Search",
      progress: "View progress",
    };
    for (const c of checks) {
      const l = field(names[c.value], c);
      rights.append(l);
    }
    who.append(
      field("Find representative", filter),
      field("Approved student", select),
    );
    vals.setAttribute("aria-label", "Scope values");
    selected.setAttribute("aria-label", "Selected students");
    limits.append(
      field("Scope", scope),
      field("Duration", duration),
      vals,
      selected,
      custom,
    );
    editor.append(E("summary", "+ Assign or change access"));
    dialog.append(editor);
    editor.append(
      editInfo,

      who,
      E("h4", "Permissions"),
      rights,
      E(
        "small",
        "Scan includes camera access. Confirm requires Scan. Block uses the Master identity record.",
      ),
      E("h4", "Coverage & expiry"),
      limits,
      btn("Save assignment", async () => {
        const p = checks.filter((c) => c.checked).map((c) => c.value);
        if (!editing && !select.value)
          throw Error("Select an approved student.");
        if (p.includes("confirm") && !p.includes("scan"))
          throw Error("Select Scan QR to allow confirmation.");
        if (
          !confirm(
            "Assign " +
              p.join(", ") +
              " to " +
              (editing?.full_name || select.selectedOptions[0]?.textContent) +
              "?",
          )
        )
          return;
        await rpc(editing ? "hc13_edit" : "hc_v7_assignment_create", {
          ...(editing ? { p_id: editing.id } : { p_user: select.value }),
          p_permissions: p,
          p_scope: scope.value,
          p_values:
            scope.value === "all"
              ? []
              : scope.value === "selected"
                ? Array.from(selected.selectedOptions, (x) => x.value)
                : vals.value
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
          p_minutes:
            Number(duration.value) ||
            Math.floor(
              (Date.parse(custom.value + "+05:30") - Date.now()) / 60000,
            ),
        });
        if (editing) {
          await openManage();
          return;
        }
        await reload();
      }),
    );
    dialog.append(E("h3", "Access & expiry"), list);
    status.textContent =
      "Assign temporary access to an approved student. Staff access is listed below.";
    await reload();
  }
  async function openIdentities() {
    startDialog("Digital Identity Management");
    const list = E("div");
    dialog.append(list);
    async function reload() {
      const rows = await rpc("hc_v7_identity_list");
      list.replaceChildren();
      for (const r of rows) {
        const line = E("div");
        line.className = "hc-v7-row";
        line.append(
          E("strong", r.full_name + " · " + r.admission_number),
          E(
            "p",
            !r.eligible
              ? "Not eligible"
              : r.enabled
                ? "Credential active"
                : "Disabled",
          ),
        );

        const extra = E("section");
        line.append(
          btn("Identity & history", async () => {
            if (extra.children.length) {
              extra.replaceChildren();
              return;
            }
            const args = { p_id: r.directory_id };
            const [x, h] = await Promise.all([
              rpc("hc13_profile", args),
              rpc("hc13_history", args),
            ]);
            if (!line.isConnected) return;
            const programme = E("input"),
              block = E("input"),
              file = E("input"),
              preview = E("div");
            file.type = "file";
            file.accept = "image/jpeg,image/png,image/webp";
            programme.value = x?.programme || "";
            block.value = x?.block || "";
            programme.maxLength = 100;
            block.maxLength = 80;
            let photo = x?.photo || "";
            if (photo) preview.append(portrait(photo));
            extra.append(
              field("Programme", programme),
              field("Hostel block", block),
              field("Authorized student photo", file),
              preview,
              btn("Clear photo", () => {
                photo = "";
                file.value = "";
                preview.replaceChildren();
              }),
              btn("Save identity", async () => {
                if (file.files.length) {
                  const img = file.files[0];
                  if (
                    img.size > 5000000 ||
                    !["image/jpeg", "image/png", "image/webp"].includes(
                      img.type,
                    )
                  )
                    throw Error("Select a JPG, PNG or WebP under 5 MB.");
                  const image = await createImageBitmap(img);
                  const canvas = E("canvas");
                  const scale = Math.min(
                    1,
                    240 / image.width,
                    300 / image.height,
                  );
                  canvas.width = Math.max(1, image.width * scale);
                  canvas.height = Math.max(1, image.height * scale);
                  canvas
                    .getContext("2d")
                    .drawImage(image, 0, 0, canvas.width, canvas.height);
                  image.close();
                  photo = canvas.toDataURL("image/jpeg", 0.8);
                }
                await rpc("hc13_save", {
                  ...args,
                  p_programme: programme.value,
                  p_block: block.value,
                  p_photo: photo,
                });
                extra.replaceChildren(E("p", "Identity saved."));
              }),
              E("h4", "Credential history"),
            );
            for (const e of h)
              extra.append(
                E(
                  "p",
                  e.event +
                    " · " +
                    new Date(e.stamp).toLocaleString() +
                    " · " +
                    (e.actor || "System"),
                ),
              );
          }),
          extra,
        );
        if (r.enabled)
          line.append(
            btn("Disable QR", async () => {
              if (confirm("Disable this credential?")) {
                await rpc("hc_v7_identity_admin", {
                  p_directory: r.directory_id,
                  p_action: "disable",
                });
                await reload();
              }
            }),
          );
        if (r.eligible)
          line.append(
            btn("Regenerate QR", async () => {
              if (
                confirm(
                  "Invalidate the previous QR permanently and generate a new one?",
                )
              ) {
                await rpc("hc_v7_identity_admin", {
                  p_directory: r.directory_id,
                  p_action: "regenerate",
                });
                await reload();
              }
            }),
          );
        list.append(line);
      }
    }
    await reload();
  }
  let lastPoll = Date.now();
  setInterval(() => {
    if (!active() || role() !== sessionRole) {
      refresh(true);
      return;
    }
    if (Date.now() - lastPoll > 8000) {
      lastPoll = Date.now();
      refresh();
    }
  }, 1000);
  let refreshTimer;
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh(true), 150);
  }
  new MutationObserver(scheduleRefresh).observe(dash, {
    attributes: true,
    attributeFilter: ["class"],
  });
  new MutationObserver(scheduleRefresh).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  window.addEventListener("focus", scheduleRefresh);
  document
    .querySelector("#refresh-account")
    ?.addEventListener("click", scheduleRefresh);
  db.auth.onAuthStateChange((event) => {
    if (
      event === "SIGNED_OUT" ||
      event === "SIGNED_IN" ||
      event === "USER_UPDATED"
    ) {
      reset();
      setTimeout(() => refresh(true), 0);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stop();
      if (mode === "Scan QR Attendance" && dialog.open) dialog.close();
    } else refresh(true);
  });
  refresh(true);
})();
