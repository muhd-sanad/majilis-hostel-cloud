(() => {
  const db = window.hcClient,
    dash = document.querySelector("#dashboard"),
    group = dash?.querySelector(".hc-services");
  if (!db || !group) return;
  const panel = document.createElement("section"),
    d = document.createElement("dialog");
  panel.className = "hc-service hc-family-link";
  panel.innerHTML =
    "<h3>Parent connections</h3><p>Verify family links for student reports and fee alerts.</p><button>Link parent</button>";
  group.append(panel);
  d.className = "hc-sheet hc-family-dialog";
  d.setAttribute("aria-label", "Parent connections");
  document.body.append(d);
  const admin = () =>
    dash.classList.contains("active") &&
    document.body.dataset.hcDashboardRole === "admin";
  function close() {
    d.close();
    d.replaceChildren();
  }
  function sync() {
    panel.hidden = !admin();
    if (!admin()) close();
  }
  new MutationObserver(sync).observe(dash, {
    attributes: true,
    attributeFilter: ["class"],
  });
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  sync();
  db.auth.onAuthStateChange((ev) => {
    if (ev === "SIGNED_OUT" || ev === "SIGNED_IN") close();
  });
  panel.querySelector("button").onclick = () => open();
  document.querySelector("#hc43-parent-toggle")?.addEventListener(
    "click",
    (ev) => {
      ev.stopImmediatePropagation();
      open();
    },
    true,
  );
  window.addEventListener("hc-link-parent", (ev) => open(ev.detail));
  async function rpc(n, args = {}) {
    const r = await db.rpc(n, args);
    if (r.error) throw r.error;
    return r.data;
  }
  const node = (tag, text) => {
    const x = document.createElement(tag);
    x.textContent = text;
    return x;
  };
  function button(label, fn) {
    const b = node("button", label);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  panel.append(button("Manage links", () => manage()));
  async function manage() {
    if (!admin() || d.open) return;
    const search = document.createElement("input"),
      note = node("p", "Loading connections…"),
      list = document.createElement("div"),
      count = node("strong", "");
    search.type = "search";
    search.placeholder = "Parent, email, student or admission number";
    search.setAttribute("aria-label", "Search family links");
    search.className = "family-search";
    note.setAttribute("role", "status");
    d.replaceChildren(
      node("h2", "Linked parents & students"),
      button("Close", close),
      button("Refresh", () => load()),
      button("New link", () => {
        close();
        open();
      }),
      search,
      note,
      count,
      list,
    );
    d.showModal();
    let rows = [],
      version = 0,
      saving = false;
    const live = () => admin() && d.open && list.isConnected;
    async function load(message = "") {
      if (saving) return;
      const current = ++version;
      rows = [];
      list.replaceChildren();
      count.textContent = "";
      note.textContent = "Loading connections…";
      try {
        const data = await rpc("hc_v7_family_links");
        if (!live() || version !== current) return;
        rows = data;
        note.textContent = message;
        render();
      } catch (err) {
        if (live()) note.textContent = message + " " + err.message;
      }
    }
    function render() {
      list.replaceChildren();
      const matches = rows.filter((r) =>
        [r.student, r.parent, r.email, r.admission, r.relationship]
          .join(" ")
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
      );
      count.textContent =
        matches.length + " of " + rows.length + " connections";
      if (!matches.length)
        list.append(
          node(
            "p",
            rows.length
              ? "No matches. Try another name or number."
              : "No family links yet. Choose New link to connect a parent.",
          ),
        );
      for (const r of matches) {
        const card = document.createElement("article"),
          tools = document.createElement("div"),
          editor = document.createElement("div");
        const parent = r.parent || r.parent_id,
          student = r.student || r.student_id;
        card.append(
          node(
            "small",
            r.verified ? "Verified link" : "Unverified · no fee access",
          ),
          node("h3", parent),
          node("div", r.email || r.parent_id),
          node("strong", student + " · " + (r.admission || r.student_id)),
          node("div", r.relationship || "Relationship missing"),
          tools,
          editor,
        );
        const cancel = () => {
          editor.replaceChildren();
          tools.hidden = false;
        };
        function edit(remove) {
          tools.hidden = true;
          const select = document.createElement("select");
          select.setAttribute("aria-label", "New relationship");
          for (const value of ["", "Mother", "Father", "Guardian"])
            select.append(new Option(value || "Select relationship", value));
          select.value = r.relationship || "";
          if (remove)
            editor.append(
              node(
                "p",
                "Unlink " +
                  parent +
                  " from " +
                  student +
                  "? This removes access through this link and stops future fee alerts. Previously delivered messages remain. Both accounts are kept.",
              ),
            );
          else editor.append(select);
          const submit = button(
            remove ? "Confirm unlink" : "Save relationship",
            async () => {
              if (saving || !live() || !editor.isConnected) return;
              saving = true;
              const controls = d.querySelectorAll("button,input,select");
              controls.forEach((c) => (c.disabled = true));
              let ok = false;
              try {
                await rpc("hc_v7_manage_link", {
                  p_parent: r.parent_id,
                  p_student: r.student_id,
                  p_revision: r.revision,
                  p_action: remove ? "unlink" : "edit",
                  p_relationship: remove ? null : select.value,
                });
                ok = true;
              } catch (err) {
                if (live()) {
                  note.textContent = err.message;
                  d.scrollTop = 0;
                }
              } finally {
                saving = false;
                controls.forEach((c) => (c.disabled = false));
              }
              if (ok && live()) {
                d.scrollTop = 0;
                await load(
                  remove
                    ? parent + " unlinked from " + student + "."
                    : "Relationship updated for " + student + ".",
                );
              }
            },
          );
          if (remove) submit.className = "family-remove";
          else {
            select.onchange = () =>
              (submit.disabled =
                !select.value || select.value === r.relationship);
            select.onchange();
          }
          editor.append(submit, button("Cancel", cancel));
        }
        const unlink = button("Unlink", () => edit(true));
        unlink.className = "family-remove";
        tools.append(
          button("Edit relationship", () => edit(false)),
          unlink,
        );
        list.append(card);
      }
    }
    search.oninput = render;
    await load();
  }

  async function options() {
    const [users, contacts, students] = await Promise.all(
      ["hc_master_users", "hc_v7_contact_list", "hc_v7_fee_students"].map((n) =>
        rpc(n),
      ),
    );
    const parents = contacts
      .filter((r) => r.active && r.role === "parent")
      .map((r) => ({
        ...r,
        email: users.find(
          (u) =>
            u.role === "parent" &&
            u.user_id === r.id &&
            u.account_status === "active",
        )?.email,
      }))
      .filter((r) => r.email);
    return [
      parents,
      students.filter(
        (s) =>
          s.admission_number?.trim() &&
          students.filter(
            (x) =>
              x.admission_number?.trim().toLowerCase() ===
              s.admission_number.trim().toLowerCase(),
          ).length === 1,
      ),
    ];
  }
  async function open(pre) {
    if (!admin() || d.open) return;
    d.innerHTML =
      '<h2>Parent connections</h2><button>Close</button><section hidden><div class="family-grid"><div>Parent<input type="search" placeholder="Name or email"><select aria-label="Parent"></select></div><div>Student<input type="search" placeholder="Name or admission number"><select aria-label="Student"></select></div></div><select aria-label="Relationship"><option value="">Select relationship</option><option>Mother</option><option>Father</option><option>Guardian</option></select><article></article><label><input type="checkbox">I verified this parent’s identity and relationship to this student.</label><button disabled>Verify &amp; link parent</button></section><p role="status">Loading accounts…</p>';
    const form = d.querySelector("section"),
      note = d.querySelector("p"),
      [p, s, rel] = d.querySelectorAll("select"),
      [a, b, check] = d.querySelectorAll("input"),
      save = form.querySelector("button");
    d.querySelector("button").onclick = close;
    d.showModal();
    const live = () => admin() && d.open && form.isConnected;
    try {
      const [parents, students] = await options();
      if (!live()) return;
      if (!parents.length || !students.length) {
        note.textContent =
          "Check account approvals, active status, parent login email and unique student admission numbers.";
        return;
      }
      function fill(input, sel, rows, describe) {
        function render() {
          sel.replaceChildren(
            new Option("Select " + sel.getAttribute("aria-label"), ""),
          );
          for (const r of rows)
            if (
              describe(r)
                .toLowerCase()
                .includes(input.value.trim().toLowerCase())
            )
              sel.append(new Option(describe(r), r.id));
        }
        render();
        input.oninput = () => {
          render();
          update();
        };
        sel.onchange = update;
      }
      fill(a, p, parents, (r) => r.name + " · " + r.email);
      fill(b, s, students, (r) => r.full_name + " · " + r.admission_number);
      if (pre) p.value = pre;
      function pair() {
        return [
          parents.find((r) => r.id === p.value),
          students.find((r) => r.id === s.value),
        ];
      }
      function update() {
        const [x, y] = pair();
        note.textContent = "";
        check.checked = false;
        save.disabled = true;
        check.disabled = !(x && y && rel.value);
        form.querySelector("article").textContent = [
          x ? x.name + " · " + x.email : "Choose a parent",
          "Existing links · " + (x?.linked || "None shown"),
          y ? y.full_name + " · " + y.admission_number : "Choose a student",
          "This grants access to student reports and future fee alerts.",
        ].join("\n");
      }
      rel.onchange = update;
      check.onchange = () => (save.disabled = !check.checked);
      update();
      form.hidden = false;
      save.onclick = async () => {
        if (!live() || !check.checked || save.disabled) return;
        const [x, y] = pair(),
          controls = form.querySelectorAll("input,select,button");
        controls.forEach((c) => (c.disabled = true));
        note.textContent = "Checking accounts…";
        try {
          const [ps, ss] = await options();
          if (!live()) return;
          if (
            !ps.some(
              (r) => r.id === x.id && r.email === x.email && r.name === x.name,
            ) ||
            !ss.some(
              (r) =>
                r.id === y.id &&
                r.admission_number === y.admission_number &&
                r.full_name === y.full_name,
            )
          )
            throw Error("Accounts changed. Reopen to review.");
          await rpc("hc_stage43_link_parent", {
            p_parent_email: x.email,
            p_admission_number: y.admission_number,
            p_relationship: rel.value,
          });
          if (!live()) return;
          form.hidden = true;
          note.textContent =
            x.name +
            " is linked to " +
            y.full_name +
            " (" +
            y.admission_number +
            "). Future fee updates will appear in the parent inbox. Push requires an enabled device.";
          const more = document.createElement("button");
          more.textContent = "Link another student";
          more.onclick = () => {
            close();
            open(x.id);
          };
          d.append(more);
          d.scrollTop = 0;
        } catch (err) {
          if (live()) {
            controls.forEach((c) => (c.disabled = false));
            update();
            note.textContent = err.message;
          }
        }
      };
    } catch (err) {
      if (live()) note.textContent = err.message;
    }
  }
})();
