(() => {
  const client = window.hcClient,
    panel = document.querySelector(".hc-reminders"),
    dash = document.getElementById("dashboard");
  if (!client || !panel) return;
  const make = (type, text) => {
    const node = document.createElement(type);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const dialog = make("dialog");
  dialog.className = "hc-sheet hc-contacts";
  dialog.setAttribute("aria-label", "Verify WhatsApp numbers");
  document.body.append(dialog);
  const button = (label, fn) => {
    const b = make("button", label);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  panel.append(button("Verify numbers", open));
  const active = () =>
    dash.classList.contains("active") &&
    document.body.dataset.hcDashboardRole === "admin";
  let session = 0;
  function close() {
    session++;
    dialog.close();
    dialog.replaceChildren();
  }
  function sync() {
    if (!active() && dialog.open) close();
  }
  dialog.oncancel = close;
  new MutationObserver(sync).observe(dash, {
    attributes: true,
    attributeFilter: ["class"],
  });
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  client.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT" || e === "SIGNED_IN") close();
  });
  window.addEventListener("hc-open-contacts", open);
  function open() {
    if (!active() || dialog.open) return;
    const id = ++session,
      valid = () => session === id && dialog.open && active();
    const search = make("input"),
      role = make("select"),
      filters = make("div"),
      stats = make("p"),
      list = make("div"),
      note = make("p");
    filters.className = "contact-tools";
    search.type = "search";
    search.placeholder = "Name, admission or phone";
    search.setAttribute("aria-label", search.placeholder);
    for (const [v, t] of [
      ["", "All contacts"],
      ["student", "Students"],
      ["parent", "Parents"],
    ])
      role.append(new Option(t, v));
    role.setAttribute("aria-label", "Contact type");
    note.setAttribute("role", "status");
    filters.append(search, role);
    dialog.replaceChildren(
      make("h2", "Verify WhatsApp numbers"),
      button("Close", close),
      button("Refresh contacts", () => fetchList()),
      make(
        "p",
        "Confirm ownership and permission to receive WhatsApp messages directly with each person. No automatic OTP is sent.",
      ),
      filters,
      note,
      stats,
      list,
    );
    dialog.showModal();
    let rows = [],
      rev = 0,
      busy = false;
    const verified = (r) => r.current && !r.duplicate && r.general;
    function render() {
      const shown = rows.filter(
        (r) =>
          (!role.value || r.role === role.value) &&
          [r.name, r.linked, r.number, r.phone]
            .join(" ")
            .toLowerCase()
            .includes(search.value.trim().toLowerCase()),
      );
      stats.textContent =
        shown.length +
        " contacts · " +
        shown.filter(verified).length +
        " ready for WhatsApp";
      list.replaceChildren();
      if (!shown.length)
        list.append(
          make(
            "p",
            "No matching accounts. Check registration approval and archived accounts.",
          ),
        );
      for (const r of shown) {
        const card = make("article"),
          top = make("div"),
          state = make(
            "span",
            !r.active
              ? "Inactive"
              : !r.general
                ? "Approval needed"
                : r.duplicate
                  ? "Duplicate number"
                  : verified(r)
                    ? "Verified"
                    : r.number
                      ? "Recheck number"
                      : "Not verified",
          );
        if (verified(r)) state.className = "ready";
        top.append(
          make("strong", (r.name || "Unnamed") + " · " + r.role),
          state,
        );
        card.append(
          top,
          make(
            "small",
            "Account ending " +
              r.id.slice(-8) +
              " · " +
              (r.phone || "No profile number"),
          ),
        );
        if (r.linked) card.append(make("p", r.linked));
        if (!r.active)
          card.append(
            make(
              "p",
              "Check approval and active status in Manage Users. Verifying a number does not enable an account.",
            ),
          );
        if (r.role === "parent" && !r.linked)
          card.append(
            make(
              "p",
              "For fee alerts, verify the student link in Parent Connections.",
            ),
          );
        if (r.role === "parent" && r.active)
          card.append(
            button("Link student", () => {
              close();
              window.dispatchEvent(
                new CustomEvent("hc-link-parent", { detail: r.id }),
              );
            }),
          );
        if (r.number) card.append(make("p", "WhatsApp " + r.number));
        const edit = make("div");
        edit.hidden = true;
        if (r.general) {
          const tel = make("input");
          tel.type = "tel";
          tel.placeholder = "+91 followed by 10 digits";
          tel.value = r.number || r.phone || "";
          tel.setAttribute("aria-label", "WhatsApp number");
          const label = make("label"),
            box = make("input");
          box.type = "checkbox";
          label.append(
            box,
            document.createTextNode(
              "I confirmed this number and consent with " +
                (r.name || "this person") +
                ".",
            ),
          );
          const saveButton = button("Save verification", () => {
            if (box.checked) save(r, tel.value.trim());
          });
          saveButton.disabled = true;
          const update = () =>
            (saveButton.disabled = !box.checked || !tel.value.trim());
          tel.oninput = () => {
            box.checked = false;
            update();
          };
          box.onchange = update;
          edit.append(tel, label, saveButton);
          card.append(
            button(r.number ? "Review number" : "Verify number", () => {
              edit.hidden = !edit.hidden;
              if (!edit.hidden) tel.focus();
            }),
          );
        }
        if (r.number)
          card.append(
            button("Revoke", () => {
              if (confirm("Remove WhatsApp approval for " + r.name + "?"))
                save(r, null);
            }),
          );
        card.append(edit);
        list.append(card);
      }
    }
    async function fetchList(message = "") {
      if (busy) return;
      const version = ++rev;
      note.textContent = "Loading contacts…";
      const { data, error } = await client.rpc("hc_v7_contact_list");
      if (!valid() || version !== rev) return;
      rows = error ? [] : data;
      render();
      note.textContent = error ? error.message : message;
    }
    async function save(r, phone) {
      if (busy || !valid()) return;
      busy = true;
      rev++;
      try {
        const { error } = await client.rpc("hc_v7_contact_save", {
          p_user: r.id,
          p_phone: phone,
          p_previous: r.number,
          p_profile: r.phone,
        });
        if (!valid()) return;
        if (error) throw error;
        busy = false;
        window.dispatchEvent(new Event("hc-contacts-changed"));
        await fetchList(
          phone
            ? "Verified " +
                r.name +
                ". Choose Custom announcement to see all eligible numbers."
            : "Verification removed.",
        );
      } catch (e) {
        if (valid()) note.textContent = e.message;
      } finally {
        busy = false;
        if (valid()) dialog.scrollTop = 0;
      }
    }
    search.oninput = role.onchange = render;
    fetchList();
  }
})();
