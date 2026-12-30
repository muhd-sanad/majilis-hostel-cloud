(() => {
  const paths = {
    close: "M6 6 18 18M18 6 6 18",
    refresh:
      "M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 15-3l2 4M20 15a8.5 8.5 0 0 1-15 3l-2-4",
    trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
    scan: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M2 12h20M7 7v2m4-2v2m5-2v2m-9 6v2m4-2v2m5-2v2",
    manual: "M9 4H5v17h14V4h-4M9 3h6v4H9zM8 13l3 3 5-6",
    shield: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5",
    card: "M2 5h20v14H2zM15 10h4m-4 4h3M5 16q3-5 7 0M10.5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
    bell: "M5 10a7 7 0 0 1 14 0v5l2 2H3l2-2zM10 20q2 2 4 0",
    read: "M2 12l5 5L17 6M11 15l2 2L23 6",
    send: "M2 11 22 2l-8 20-3-8zM11 14 22 2",
    copy: "M8 8h12v13H8zM4 16H3V3h12v1",
    clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2",
    tune: "M4 6h4m4 0h8M4 12h9m4 0h3M4 18h2m4 0h10M8 4v4h4V4zM13 10v4h4v-4zM6 16v4h4v-4z",
    chart: "M3 18h18M6 14v-4m6 4V4m6 10V8",
    save: "M5 12l5 5L20 6",
    receipt: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6m-6 4h6",
    sun: "M2 17h20M4 20h16M6 17a6 6 0 0 1 12 0M12 3v4M4 7l2 2m14-2-2 2",
    food: "M4 3v6q3 5 6 0V3M7 3v18M18 3q-5 3-4 11h4m0-11v18",
    tea: "M3 9h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 10h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2",
    moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z",
    chat: "M4 16a9 9 0 1 1 4 4l-6 2zM8 12h8",
    mail: "M3 5h18v14H3zM3 6l9 7 9-7",
    people:
      "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20q1-6 7-6t7 6M16 5q6 3 0 6m2 4q3 1 4 5",
  };
  const map = {
    "Refresh accounts": "refresh",
    "Create fee": "card",
    "Remind students without a response": "bell",
    "Close registrations": "clock",
    "Export CSV": "receipt",
    "Export VCF": "people",
    "Export filtered fees CSV": "receipt",
    "Upload / replace sound": "bell",
    "Preview current sound": "bell",
    "Remove custom sound": "trash",
    "Time · India": "clock",
    "Send announcement": "send",
    "Link parent": "people",
    "Manage links": "shield",
    "Review recipients": "people",
    "WhatsApp broadcast": "chat",
    "Verify & prepare": "shield",
    "Scan QR Attendance": "scan",
    "Manual attendance": "manual","Shared register":"chart","Start rear camera":"scan","Save assignment":"save","Edit assignment":"tune","Export attendance CSV":"receipt","× Remove access":"trash",
    "Attendance progress": "chart",
    "Attendance access": "shield","Attendance powers":"shield",
    "Digital Identity Management": "card",
    "Notification settings": "tune",
    Schedule: "clock",
    Channels: "send",
    Rules: "tune",
    Activity: "chart",
    "Save settings": "save",
    "Hostel fees": "card",
    "Payment records": "receipt",
    "Payment history": "clock",
    "Record payment": "card",
    "Confirm payment": "save",
    "View fees": "card",
    "Save menu": "save",
    "Meals & reports": "food",
    Breakfast: "sun",
    Lunch: "food",
    "Evening tea": "tea",
    Dinner: "moon",
    "Verify numbers": "shield",
    "Verify WhatsApp numbers": "shield",
    "Review queue": "send",
    "Select visible": "read",
    "Mark all as read": "read",
    "Enable / test notifications": "bell",
    "Enable background push": "send",
    "Delete all notifications": "trash",
    "WhatsApp broadcasts": "chat",
    "Smart Fee Reminder Centre": "bell",
    "Brevo email": "mail",
    "WhatsApp API": "chat",
    "Schedule reminders": "clock",
    "Attendance Management": "manual",
    "Tomorrow’s Meals": "food",
    "Notification Center": "bell",
    "Collections by payment date": "chart",
  };
  const selector =
    "button,.fixed16 strong,.hc-stats small,.hc-smart-share>strong,.meal15,.hc14-grid label,.top16 h2,.hc47-center header h3,#hc-v7-attendance-workspace>h3";
  function decorate(e) {
    const t = e.textContent.trim(),
      single = /^close(?:\s*[×✕x])?$/i.test(t)
        ? "close"
        : /^(refresh( shared register| list| access| accounts| users| contacts| complaints| requests| registrations)?|reload|reload list)$/i.test(
              t,
            )
          ? "refresh"
          : t === "Delete"
            ? "trash"
            : "";
    const k =
      single ||
      map[t] ||
      (/^Copy /.test(t)
        ? "copy"
        : /^Send (inbox|announcement)/.test(t)
          ? "send"
          : null);
    if (!k || !Object.hasOwn(paths, k)) {
      if (e.dataset.icon16) {
        delete e.dataset.icon16;
        e.classList.remove("only16");
        e.style.removeProperty("--icon16");
      }
      return;
    }
    if (e.dataset.icon16 === k) return;
    e.dataset.icon16 = k;
    e.style.setProperty(
      "--icon16",
      'url("data:image/svg+xml,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="black" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85"><path d="' +
            paths[k] +
            '"/></svg>',
        ) +
        '")',
    );
    e.classList.toggle("only16", !!single);
    if (single) {
      if (!e.hasAttribute("aria-label"))
        e.setAttribute("aria-label", t.replace(/ ×$/, ""));
      e.title = e.getAttribute("aria-label");
    }
  }
  function scan(e) {
    if (e.nodeType !== 1) return;
    if (e.matches(selector)) decorate(e);
    e.querySelectorAll(selector).forEach(decorate);
  }
  scan(document.body);
  new MutationObserver((entries) => {
    for (const m of entries) {
      if (m.target.matches?.(selector)) decorate(m.target);
      m.addedNodes.forEach(scan);
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
