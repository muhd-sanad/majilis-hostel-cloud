
/* Majilis Hostel Cloud — Stage 2 Registration Fix */
(() => {
  // Keep recovery tokens in the URL until Supabase has consumed them.
  const initialRecoveryLink = /(?:^|[&#?])type=recovery(?:&|$)/.test(location.hash + '&' + location.search) || /(?:^|[?&])code=/.test(location.search) || new URLSearchParams(location.search).get('hc_recovery') === '1' || location.hash === '#reset-password';
  window.hcRecoveryLinkOpening = initialRecoveryLink;
  const cfg = window.HOSTEL_SUPABASE;
  const client = window.hcClient =
    window.supabase && cfg?.url && cfg?.publishableKey
      ? window.supabase.createClient(
          cfg.url,
          cfg.publishableKey,
          {global: {fetch: async (url, options = {}) => {
            const controller = new AbortController();
            const abort = () => controller.abort();
            if (options.signal?.aborted) abort();
            options.signal?.addEventListener("abort", abort, {once: true});
            const timer = setTimeout(abort, 20000);
            try { return await fetch(url, {...options, signal: controller.signal}); }
            finally {
              clearTimeout(timer);
              options.signal?.removeEventListener("abort", abort);
            }
          }}}
        )
      : null;

  const $ = id => document.getElementById(id);
  const pages = [...document.querySelectorAll(".page")];
  let sessionLoadingTimer;
  $("session-retry").onclick = () => location.reload();

  const roleNames = {
    student: "Student",
    parent: "Parent / Guardian",
    warden: "Matter",
    principal: "Principal"
  };

  const roleFields = {
    student: [
      ["admissionNumber", "Admission Number", "text"],
      ["course", "Course", "text"],
      ["programme", "Programme", "text"],
      ["year", "Academic Year", "text"],
      ["guardianName", "Parent / Guardian Name", "text"]
    ],
    parent: [
      ["relationship", "Relationship to student", "select"],
      ["studentName", "Student Full Name", "text"],
      ["childAdmission", "Student Admission Number", "text"]
    ],
    warden: [],
    principal: []
  };

  let role = "student";
  let completionMode = false;
  let submitting = false;

  function msg(id, value) {
    const el = $(id);
    if (el) el.textContent = value || "";
  }

  const navAccount = document.querySelector(".top .nav-btn");
  let signingOut = false;
  let loginBusy = false;
  let authEpoch = 0;
  let accountFlight = null;
  let currentUserId = null;
  function updateNav(session) {
    if (!navAccount) return;
    navAccount.textContent = session ? "Sign Out" : "Sign In";
    navAccount.href = session ? "#dashboard" : "#login";
    document.querySelectorAll(".top a[href=\"#home\"], .top a[data-hc-home]").forEach(a => { a.dataset.hcHome = "true"; a.href = session ? "#dashboard" : "#home"; });
    const back = $("hc-return-dashboard"); if (back) back.hidden = !session;
  }
  function clearAccount() {
    authEpoch++;
    currentUserId = null;
    approvalRows = [];
    accessUser = null;
    $("admin-requests").replaceChildren();
    $("admin-review").hidden = true;
    $("access-control").hidden = true;
    document.body.dataset.hcDashboardRole = "";
    msg("dashboard-title", "Your Dashboard");
    msg("dashboard-message", "");
    updateNav(null);
    show("login");
  }
  async function signOut() {
    if (signingOut || !client) return;
    signingOut = true;
    authEpoch++;
    $("logout").disabled = true;
    navAccount?.setAttribute("aria-disabled", "true");
    try {
      if(window.hc50Disable) await window.hc50Disable();
      const {error} = await client.auth.signOut({scope: "local"});
      if (error) throw error;
      sessionStorage.removeItem("hc_registration");
      clearAccount();
      // A fresh document discards every module's cached student records.
      history.replaceState(null, "", location.pathname + location.search + "#login");
      location.reload();
    } catch (error) {
      alert("Sign out failed: " + errorMessage(error));
    } finally {
      signingOut = false;
      $("logout").disabled = false;
      navAccount?.removeAttribute("aria-disabled");
    }
  }
  navAccount?.addEventListener("click", e => {
    if (navAccount.textContent !== "Sign Out" && !signingOut) return;
    e.preventDefault();
    signOut();
  });
  function goDashboard() {
    if (signingOut || !client || window.hcRecoveryLinkOpening) return;
    // Keep the active dashboard mounted while account access is revalidated.
    const overview = () => {
      if (!$('dashboard').classList.contains('active')) return;
      document.querySelector('#hc-desktop-sidebar .hc-side-link')?.click();
      window.scrollTo(0, 0);
    };
    overview();
    refreshAccount().then(overview).catch(error => alert(errorMessage(error)));
  }
  window.hcGoDashboard = goDashboard;
  document.addEventListener("click", e => {
    const home = e.target.closest('.top a[data-hc-home], .top a[href="#home"], #hc-return-dashboard');
    if (home && !window.hcRecoveryLinkOpening && (currentUserId || $('dashboard').classList.contains('active') || navAccount?.textContent === 'Sign Out')) {
      e.preventDefault(); e.stopImmediatePropagation(); goDashboard();
    }
  }, true);
  function show(name) {
    if (name === "home" && (currentUserId || $("dashboard").classList.contains("active")) && !window.hcRecoveryLinkOpening) { goDashboard(); return; }
    if (name !== "session-loading") {
      delete document.documentElement.dataset.sessionChecking;
      clearTimeout(sessionLoadingTimer);
    }
    if (!$(name)?.classList.contains("page")) {
      name = "home";
    }

    pages.forEach(page => {
      page.classList.toggle("active", page.id === name);
    });

    if (name !== "session-loading" && location.hash !== "#" + name && !(name === "reset-password" && window.hcRecoveryLinkOpening)) {
      history.replaceState(null, "", "#" + name);
    }

    window.scrollTo(0, 0);
  }

  function errorMessage(error) {
    if (String(error?.message || "").includes("hc49_")) {
      return "Parent registration setup is required. Ask Master to run PARENT_REGISTRATION_FIX.sql, then sign in again.";
    }
    return error?.message ||
      "Something went wrong. Please try again.";
  }

  function makeField([name, label, type]) {
    const wrap = document.createElement("label");
    wrap.textContent = label;

    const el = document.createElement(
      ["select", "gender"].includes(type) ? "select" : "input"
    );

    if (["select", "gender"].includes(type)) {
      (type === "gender" ? ["", "Male", "Female", "Other", "Prefer not to say"] : ["", "Father", "Mother", "Legal Guardian", "Other"])
        .forEach(value => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent =
            value || (type === "gender" ? "Select gender" : "Select relationship");
          el.append(option);
        });
    } else {
      el.type = "text";
      el.placeholder = label;
      el.maxLength = 120;
    }

    el.name = name;
    el.required = true;
    wrap.append(el);
    return wrap;
  }

  function parentRegistrationHint(selected) {
    $("parent-registration-hint")?.remove();
    if (selected !== "parent") return;
    const hint = document.createElement("p");
    hint.id = "parent-registration-hint";
    hint.className = "hint";
    hint.textContent = "Enter each child’s admission number. Master must verify every parent-child link before access is granted.";
    $("role-fields").after(hint);
  }

  function selectRole(next) {
    completionMode = false;
    if (!Object.prototype.hasOwnProperty.call(roleNames, next)) return;
    role = next;$("wa15reg").hidden=!['student','parent'].includes(role);
    sessionStorage.setItem('hc_selected_registration_role', role);

    const form = $("registration-form");
    form.reset();

    const email = form.querySelector('[name="email"]');
    if (email) email.readOnly = false;

    ["password", "confirm"].forEach(name => {
      const el = form.querySelector(
        `[name="${name}"]`
      );

      if (el) {
        el.required = true;
        const label = el.closest("label");
        if (label) label.hidden = false;
      }
    });

    const choices = $("completion-roles");
    if (choices) choices.remove();

    msg("form-title", roleNames[role] + " Registration");

    $("role-fields").replaceChildren(
      ...roleFields[role].map(makeField)
    );

    parentRegistrationHint(role);
    window.hcUpgradeRender?.(role);
    msg("form-error", "");
    show("register");
  }

  async function submitRequest(fields, selectedRole) {
    const params = {
      p_role: selectedRole,
      p_full_name: String(fields.fullName || "").trim(),
      p_phone: String(fields.phone || "").trim(),
      p_admission: fields.admissionNumber || null,
      p_course: fields.course || null,
      p_programme: fields.programme || null,
      p_year: fields.year || null,
      p_student_name: fields.studentName || null,
      p_relationship: fields.relationship || null
    };

    const { error } = await client.rpc(
      selectedRole === "parent" ? "hc49_submit_parent_registration" : selectedRole === "principal" ? "hc_stage46_submit_principal_registration" : "hc_submit_registration",
      params
    );

    if (error) throw error;


    if(fields.wa15&&["student","parent"].includes(selectedRole)){
     const contact=await client.rpc("hc15_phone",{p_phone:fields.wa15,p_opt:true});
     if(contact.error)window.alert("Registration submitted. Please set your WhatsApp number after approval.");
    }
    // Confirm the request was really saved.
    const {
      data: { user },
      error: userError
    } = await client.auth.getUser();

    if (userError || !user) {
      throw new Error("Authentication session expired.");
    }

    const {
      data: saved,
      error: checkError
    } = await client
      .from("registration_requests")
      .select("status,requested_role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (checkError) throw checkError;

    if (
      !saved ||
      saved.status !== "pending" ||
      saved.requested_role !== selectedRole
    ) {
      throw new Error(
        "Registration was not confirmed in Supabase."
      );
    }
  }

  function pending(message, allowCompletion = false) {
    msg("pending-greeting", message);
    const chip = $("account-status-chip");
    if (chip) {
      const status = allowCompletion ? "Registration Incomplete" :
        message.toLowerCase().includes("rejected") ? "Registration Rejected" :
        message.toLowerCase().includes("verify your email") || message.includes("NOT saved") ? "Email Verification Required" : "Pending Approval";
      chip.textContent = status;
      chip.className = "status-chip" + (status === "Registration Rejected" ? " rejected-chip" : "");
    }

    const button = $("complete-registration");
    if (button) button.hidden = !allowCompletion;

    show("pending");
  }

  function refreshAccount() {
    if (!client || signingOut) return Promise.resolve();
    if (accountFlight) return accountFlight;
    accountFlight = loadAccount(authEpoch).finally(() => { accountFlight = null; });
    return accountFlight;
  }
  async function loadAccount(epoch) {
    const {
      data: { user },
      error
    } = await client.auth.getUser();

    if (epoch !== authEpoch || signingOut) return;
    if (error || !user) {
      // A temporary network failure must not replace the signed-in layout.
      if (error && ![401,403].includes(error.status) && error.name !== "AuthSessionMissingError") throw error;
      clearAccount();
      return;
    }
    currentUserId = user.id;
    updateNav({user});

    const {
      data: profile,
      error: profileError
    } = await client
      .from("profiles")
      .select("role,full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    const {
      data: request,
      error: requestError
    } = await client
      .from("registration_requests")
      .select("status,requested_role,full_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (epoch !== authEpoch || signingOut) return;
    if (requestError) throw requestError;

    const activeRoles = [
      "admin",
      "principal",
      "warden",
      "student",
      "parent"
    ];

    if (profile?.role === "worker" && (!request || request.status === "approved")) {
      const access = await client.rpc("hc_v7_my_worker_access");
      if (epoch !== authEpoch || signingOut) return;
      if (access.error) throw access.error;
      if (access.data === true) activeRoles.push("worker");
      else if (request) {
        pending("Worker access is inactive. Contact the Master Administrator.");
        return;
      }
    }
    if (
      profile &&
      activeRoles.includes(profile.role) &&
      (!request || request.status === "approved")
    ) {
      const displayRole =
        profile.role === "admin"
          ? "Master"
          : profile.role[0].toUpperCase() +
            profile.role.slice(1);

      document.body.dataset.hcDashboardRole = profile.role;
      msg(
        "dashboard-title",
        (profile.role==="warden"?"Matter":displayRole) + " Dashboard"
      );

      msg(
        "dashboard-message",
        "Signed in as " +
          (profile.full_name || user.email) +
          ". Account access verified."
      );

      $("admin-review").hidden =
        profile.role !== "admin";

      show("dashboard");

      if (profile.role === "admin") {
        await loadRequests();
      }

      return;
    }

    if (request?.status === "pending") {
      pending(
        (request.full_name || "Your") +
          " registration is awaiting Master approval."
      );
      return;
    }

    if (request?.status === "rejected") {
      pending(
        "Your registration was rejected. " +
          "Contact the Help Desk."
      );
      return;
    }

    // Resume a new signup after email verification.
    const saved = sessionStorage.getItem(
      "hc_registration"
    );

    if (saved) {
      let draft;

      try {
        draft = JSON.parse(saved);
      } catch {
        sessionStorage.removeItem("hc_registration");
      }

      if (
        draft &&
        draft.email?.toLowerCase() ===
          user.email?.toLowerCase()
      ) {
        await submitRequest(
          draft.fields,
          draft.role
        );

        sessionStorage.removeItem("hc_registration");

        pending(
          "Your registration request is saved " +
            "and awaiting Master approval."
        );

        return;
      }
    }

    pending(
      "No registration request was found. " +
        "Tap Complete Registration to submit your details.",
      true
    );
  }

  let approvalTab = "pending";
  let approvalRows = [];
  let approvalBusy = false;

  const dateLabel = value => value
    ? new Date(value).toLocaleString(undefined, {dateStyle:"medium", timeStyle:"short"})
    : "Not recorded";

  function renderApprovalRows() {
    const box = $("admin-requests");
    box.replaceChildren();
    document.querySelectorAll("[data-approval-tab]").forEach(button => {
      const active = button.dataset.approvalTab === approvalTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    const query = ($("hc-approval-search")?.value || "").trim().toLocaleLowerCase();
    const filtered = approvalRows.filter(r => r.status === approvalTab && (!query || [r.full_name,r.email,r.admission_number,r.requested_role,r.student_name].some(v => String(v || "").toLocaleLowerCase().includes(query))));
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "approval-empty";
      empty.textContent = approvalTab === "pending"
        ? "No pending registrations. New requests will appear here after successful submission."
        : `No ${approvalTab} registrations in the recorded history.`;
      box.append(empty);
      return;
    }
    for (const r of filtered) {
      const item = document.createElement("article");
      item.className = "approval-item";
      const header = document.createElement("div");
      header.className = "approval-item-head";
      const heading = document.createElement("div");
      const name = document.createElement("h3");
      name.textContent = r.full_name || "Unnamed applicant";
      const email = document.createElement("p");
      email.textContent = r.email || "Email unavailable";
      heading.append(name,email);
      const status = document.createElement("span");
      status.className = "approval-pill " + r.status;
      status.textContent = r.status[0].toUpperCase() + r.status.slice(1);
      header.append(heading,status);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "hc-request-delete";
      remove.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M10 11v6M14 11v6"/></svg>';
      remove.title = "Delete registration request";
      remove.setAttribute("aria-label", "Delete registration request for " + (r.full_name || r.email));
      remove.disabled = approvalBusy;
      remove.onclick = async (event) => {
        event.stopPropagation();
        if (approvalBusy || !confirm(`Remove ${r.full_name || r.email} from registration approvals? Login access and the existing approval decision will not change.`)) return;
        approvalBusy = true;
        document.querySelectorAll(".hc-request-delete, .approval-actions button").forEach(b => b.disabled = true);
        try {
          const {error} = await client.rpc("hc_master_archive_registration", {p_user_id:r.user_id,p_expected_status:r.status});
          if (error) throw error;
          await loadRequests();
        } catch (error) { alert("Could not delete request: " + errorMessage(error)); }
        finally { approvalBusy = false; document.querySelectorAll(".hc-request-delete, .approval-actions button").forEach(b => b.disabled = false); }
      };
      header.append(remove);

      const details = document.createElement("div");
      details.className = "approval-details";
      const pairs = [
        ["Requested role", r.requested_role || "Unknown"],
        ["Submitted", dateLabel(r.created_at)],
        ...(r.admission_number ? [["Admission no.",r.admission_number]] : []),
        ...(r.student_name ? [["Student",r.student_name]] : []),
        ...(r.phone ? [["Phone",r.phone]] : []),
        ...(r.status !== "pending" ? [["Decision date",dateLabel(r.reviewed_at)]] : [])
      ];
      for (const [label,value] of pairs) {
        const field = document.createElement("div");
        const key = document.createElement("small");
        key.textContent = label;
        const val = document.createElement("span");
        val.textContent = value;
        field.append(key,val);
        details.append(field);
      }
      item.append(header,details);
      if (r.status === "pending") {
        const actions = document.createElement("div");
        actions.className = "approval-actions";
        for (const [label,approve] of [["Approve",true],["Reject",false]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = approve ? "approve-action" : "reject-action";
          button.textContent = label;
          button.disabled = approvalBusy;
          button.onclick = async () => {
            if (approvalBusy) return;
            const action = approve ? "approve" : "reject";
            if (!confirm(`Are you sure you want to ${action} ${r.full_name || r.email} (${r.requested_role})?`)) return;
            approvalBusy = true;
            document.querySelectorAll(".approval-actions button").forEach(b => b.disabled = true);
            msg("admin-status", `Processing ${action} decision…`);
            try {
              const {error} = await client.rpc(r.requested_role === "parent" ? "hc49_review_parent_registration" : r.requested_role === "student" ? "hc_stage4_review_student_registration" : r.requested_role === "principal" ? "hc_stage46_review_principal_registration" : "hc_review_registration", {p_user_id:r.user_id,p_approve:approve});
              if (error) throw error;
              window.dispatchEvent(new Event("hc-directory-changed"));
              await loadRequests();
              msg("admin-status", `${approve ? "Approved" : "Rejected"} ${r.full_name || r.email}. History updated.`);
            } catch (error) {
              msg("admin-status", `Decision failed: ${errorMessage(error)}`);
              alert("Approval action failed: " + errorMessage(error));
            } finally {
              approvalBusy = false;
              document.querySelectorAll(".approval-actions button").forEach(b => b.disabled = false);
            }
          };
          actions.append(button);
        }
        item.append(actions);
      }
      if (r.status === "approved") {
        const manage = document.createElement("button");
        manage.type = "button";
        manage.className = "secondary";
        manage.textContent = "Manage Access";
        manage.onclick = () => openAccess(r);
        item.append(manage);
      }
      box.append(item);
    }
  }

  const permissionLabels = {
    students_view: "View student records",
    attendance_manage: "Manage attendance",
    attendance_delegate: "Delegate attendance powers (Matter only)",
    attendance_correct: "Correct finalized attendance (separate Matter permission)",
    room_verify: "Verify student room allocation",
    room_change_approve: "Approve student room change requests",
    movement_manage: "Record departures and returns",
    leave_view: "View leave requests",
    leave_final_approve: "Final leave approval (special Matter permission)",
    reports_view: "View hostel reports",
    complaints_view: "View student complaints (special Matter permission)",
    parent_link_manage: "Manage verified parent links (special Matter permission)"
  };
  let accessUser = null;
  async function openAccess(record) {
    accessUser = record.user_id;
    $("access-control").hidden = false;
    msg("access-person", (record.full_name || record.email) + " — " + record.email);
    msg("access-message", "Loading permissions…");
    const options = $("access-options");
    options.replaceChildren();
    const {data,error} = await client.rpc("hc_get_user_permissions", {p_user_id:accessUser});
    if (error) {msg("access-message", "Setup required: " + errorMessage(error));return;}
    if (accessUser !== record.user_id) return;

    const deadlines=await client.rpc("hc13_deadlines",{p_user_id:accessUser});
    if(accessUser!==record.user_id)return;
    if(deadlines.error){msg("access-message","Install RC13 SQL to manage grants.");return}
    const existing = Object.fromEntries((data || []).map(row=>[row.permission,row.enabled]));
    for (const [key,label] of Object.entries(permissionLabels)) {
      const wrap = document.createElement("label");
      wrap.className = "access-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.permission = key;
      checkbox.checked = existing[key] === true;
      if (["leave_final_approve","complaints_view","parent_link_manage","attendance_delegate"].includes(key) && record.requested_role !== "warden") checkbox.disabled = true;
      const caption = document.createElement("span");
      caption.textContent = label;

      if(record.requested_role==="warden"&&["students_view","attendance_correct","movement_manage","leave_view","reports_view","room_verify","room_change_approve"].includes(key)){
       const when=document.createElement("input");when.type="datetime-local";when.dataset.until=key;
       when.setAttribute("aria-label",label+" expiry IST");when.style.cssText="display:block;width:100%;max-width:235px;height:40px";
       when.disabled=!checkbox.checked;checkbox.onchange=()=>when.disabled=!checkbox.checked;
       if(deadlines.data?.[key])when.value=new Date(Date.parse(deadlines.data[key])+19800000).toISOString().slice(0,16);
       caption.append(document.createElement("br"),"Expiry (IST) · blank for permanent",when);
      }
      wrap.append(checkbox,caption);
      options.append(wrap);
    }
    // Student Representative is an independent 24-hour grant, not a permanent permission.
    const old = document.getElementById('hc-rep-master-control');if(old)old.remove();
    const rep = document.createElement('div');rep.id='hc-rep-master-control';rep.className='panel';
    rep.innerHTML='<h3>Student Representative · 24 hours</h3><p class="hint">Temporary access to shared attendance for 24 hours. No finalization, corrections or approvals.</p><p id="hc-rep-master-status" role="status">Checking eligibility…</p><div class="actions"><button type="button" id="hc-rep-grant">Assign for 24 hours</button><button type="button" class="secondary" id="hc-rep-revoke">Revoke now</button></div>';
    options.after(rep);
    const status=rep.querySelector('#hc-rep-master-status');
    const grant=rep.querySelector('#hc-rep-grant'),revoke=rep.querySelector('#hc-rep-revoke');
    const eligible=record.requested_role==='student';grant.disabled=!eligible;revoke.disabled=!eligible;
    const target=accessUser;
    const refreshRep=async()=>{if(!eligible){status.textContent='Only approved Student accounts are eligible.';return;}const {data,error}=await client.rpc('hc_rep_status',{p_student_user_id:target});if(error){status.textContent='Status unavailable: '+errorMessage(error);return;}const item=data?.[0];status.textContent=item?.active?'Active until '+new Date(item.expires_at).toLocaleString():item?'Inactive / expired':'Not assigned';};
    const changeRep=async enabled=>{if(!eligible||accessUser!==target)return;if(!confirm(enabled?'Assign Student Representative duties for 24 hours?':'Revoke Student Representative duties now?'))return;grant.disabled=true;revoke.disabled=true;status.textContent='Updating…';const {error}=await client.rpc('hc_rep_set_24h',{p_student_user_id:target,p_enable:enabled});if(error)status.textContent='Failed: '+errorMessage(error);else await refreshRep();grant.disabled=false;revoke.disabled=false;};
    grant.onclick=()=>changeRep(true);revoke.onclick=()=>changeRep(false);await refreshRep();
    msg("access-message", "Permanent permissions remain subject to each feature’s role restrictions. Student attendance access uses the separate 24-hour representative grant.");
    $("access-control").scrollIntoView({behavior:"smooth",block:"start"});
  }
  $("access-close").onclick = () => {$("access-control").hidden=true;accessUser=null;};
  $("access-save").onclick = async () => {
    if (!accessUser || !$("access-options").querySelector("input")) return;
    const permissions = Object.fromEntries([...$("access-options").querySelectorAll("input[data-permission]")]
      .filter(input=>!input.disabled).map(input=>[input.dataset.permission,input.checked]));
    const button = $("access-save");button.disabled=true;
    msg("access-message", "Saving permissions…");
    try {
      const {error} = await client.rpc("hc13_grant", {p_until:Object.fromEntries([...$("access-options").querySelectorAll("input[data-until]")].filter(x=>x.value&&!x.disabled).map(x=>[x.dataset.until,x.value+"+05:30"])),
        p_user_id:accessUser,p_permissions:permissions
      });
      if (error) throw error;
      msg("access-message", "Permissions saved successfully.");
    } catch (error) {msg("access-message", "Save failed: " + errorMessage(error));}
    finally {button.disabled=false;}
  };

  async function loadRequests() {
    msg("admin-status", "Loading registration requests…");
    const {data,error} = await client.from("registration_requests")
      .select("user_id,full_name,email,phone,requested_role,admission_number,student_name,status,created_at,reviewed_at")
      .eq("hc_archived", false)
      .order("created_at", {ascending:false})
      .limit(1000);
    if (error) {
      msg("admin-status", "Could not load registrations: " + errorMessage(error));
      return;
    }
    approvalRows = data || [];
    for (const status of ["pending","approved","rejected"]) {
      msg("count-"+status, String(approvalRows.filter(r=>r.status===status).length));
    }
    msg("count-all",String(approvalRows.length));
    msg("admin-status", approvalRows.length >= 1000
      ? "Showing the latest 1,000 requests; counts reflect only those loaded."
      : "");
    renderApprovalRows();
  }
  document.querySelectorAll("[data-approval-tab]").forEach(button => {
    button.addEventListener("click", () => {
      approvalTab = button.dataset.approvalTab;
      renderApprovalRows();
    });
  });
  const approvalSearch = $("hc-approval-search");
  const approvalClear = $("hc-approval-clear");
  approvalSearch?.addEventListener("input", () => {
    if (approvalClear) approvalClear.hidden = !approvalSearch.value;
    renderApprovalRows();
  });
  approvalClear?.addEventListener("click", () => {
    approvalSearch.value = "";
    approvalSearch.dispatchEvent(new Event("input", {bubbles:true}));
    approvalSearch.focus();
  });
  $("reload-requests").addEventListener("click", () => loadRequests().catch(e => msg("admin-status",errorMessage(e))));

  // Page and role navigation.
  document.addEventListener("click", event => {
    const roleButton =
      event.target.closest("[data-role]");

    if (roleButton) {
      selectRole(roleButton.dataset.role);
      return;
    }

    const pageButton =
      event.target.closest("[data-page]");

    if (pageButton) {
      show(pageButton.dataset.page);
    }
  });

  window.addEventListener("hashchange", () => {
    const name = location.hash.slice(1);

    if (name === "home" && (currentUserId || $("dashboard").classList.contains("active")) && !window.hcRecoveryLinkOpening) { goDashboard();
    } else if (name === "dashboard" || name === "pending") {
      refreshAccount().catch(error => {
        alert(errorMessage(error));
      });
    } else if (name === 'register') {
      const savedRole = sessionStorage.getItem('hc_selected_registration_role');
      if (savedRole && Object.prototype.hasOwnProperty.call(roleNames, savedRole)) {
        selectRole(savedRole);
      } else {
        show('choose');
      }
    } else if ($(name)?.classList.contains("page")) {
      pages.forEach(page => {
        page.classList.toggle(
          "active",
          page.id === name
        );
      });
    }
  });

  // Complete registration for an existing Worker account.
  const completeButton = $("complete-registration");

  if (completeButton) {
    completeButton.addEventListener("click", async () => {
      try {
        if (!client) {
          throw new Error(
            "Supabase connection unavailable."
          );
        }

        const {
          data: { user },
          error
        } = await client.auth.getUser();

        if (error || !user) {
          show("login");
          return;
        }

        const {
          data: profile,
          error: profileError
        } = await client
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        const {
          data: request,
          error: requestError
        } = await client
          .from("registration_requests")
          .select("status")
          .eq("user_id", user.id)
          .maybeSingle();

        if (requestError) throw requestError;

        if (
          request ||
          (profile && profile.role !== "worker")
        ) {
          await refreshAccount();
          return;
        }

        selectRole("warden");
        completionMode = true;

        const form = $("registration-form");
        const email = form.querySelector(
          '[name="email"]'
        );

        email.value = user.email;
        email.readOnly = true;

        for (const name of ["password", "confirm"]) {
          const el = form.querySelector(
            `[name="${name}"]`
          );

          if (el) {
            el.required = false;

            const label = el.closest("label");
            if (label) label.hidden = true;
          }
        }

        // Continue with the account type selected before email verification.
        // Never inject role-switching buttons inside a registration form.
        try {
          const saved = JSON.parse(sessionStorage.getItem('hc_registration') || 'null');
          if (saved?.email?.toLowerCase() === user.email?.toLowerCase() && roleNames[saved.role]) {
            role = saved.role;$("wa15reg").hidden=!["student","parent"].includes(role);
            $("role-fields").replaceChildren(...roleFields[role].map(makeField));
            parentRegistrationHint(role);
            window.hcUpgradeRender?.(role);
            Object.entries(saved.fields || {}).forEach(([name, value]) => {
              const input = form.elements.namedItem(name);
              if (input && value != null) input.value = value;
            });
          }
        } catch (_) { /* Optional saved registration draft. */ }
        msg(
          "form-title",
          "Complete Registration — " + roleNames[role]
        );
      } catch (error) {
        alert(errorMessage(error));
      }
    });
  }

  // Submit registration.
  $("registration-form").addEventListener(
    "submit",
    async event => {
      event.preventDefault();

      if (submitting) return;

      const form = event.currentTarget;
      const data = Object.fromEntries(
        new FormData(form)
      );

      msg("form-error", "");

      if (
        !completionMode &&
        data.password !== data.confirm
      ) {
        msg(
          "form-error",
          "Passwords do not match."
        );
        return;
      }

      if (!form.reportValidity()) return;

      // Check student-specific fields before creating an Auth account.
      // Otherwise the account can be created while the registration request fails.
      if (role === "student" && ["course", "programme", "year"].some(name => !String(data[name] || "").trim())) {
        msg("form-error", "Please enter Course, Programme and Academic Year.");
        show("register");
        return;
      }


      if(["student","parent"].includes(role)&& (data.wa15ok||data.wa15?.trim())&&(!data.wa15ok||!/^(?:[6-9]\d{9}|\+[1-9]\d{10,14})$/.test(data.wa15.replace(/[ ()-]/g,'')))){msg("form-error","Enter a valid WhatsApp number and tick consent, or leave both blank.");return}
      submitting = true;

      const button = form.querySelector(
        '[type="submit"]'
      );

      button.disabled = true;

      try {
        const fields = {
          fullName: data.fullName,
          phone: data.phone,wa15:data.wa15ok?data.wa15:null,
          admissionNumber: data.admissionNumber,
          course: data.course,
          programme: data.programme,
          year: data.year,
          studentName: data.studentName,
          relationship: data.relationship
        };

        if (completionMode) {
          const {
            data: { user },
            error
          } = await client.auth.getUser();

          if (error || !user) {
            throw new Error(
              "Please sign in again."
            );
          }

          if (
            user.email?.toLowerCase() !==
            data.email?.toLowerCase()
          ) {
            throw new Error(
              "Registration email does not match " +
                "the signed-in account."
            );
          }

          await submitRequest(fields, role);
          await window.hcUpgradeSave?.(role, form);

          sessionStorage.removeItem(
            "hc_registration"
          );

          completionMode = false;

          pending(
            "Your registration request was saved " +
              "in Supabase and is awaiting Master approval."
          );

          return;
        }

        // New account signup.
        sessionStorage.setItem(
          "hc_registration",
          JSON.stringify({
            email: data.email,
            role,
            fields: {...fields, gender:data.gender, guardianName:data.guardianName, guardianPhone:data.guardianPhone, childAdmission:data.childAdmission, childGender:data.childGender}
          })
        );

        const {
          data: signup,
          error
        } = await client.auth.signUp({
          email: data.email,
          password: data.password,
          options: {
            emailRedirectTo:
              location.origin +
              location.pathname +
              "#pending",
            data: {
              full_name: data.fullName
            }
          }
        });

        if (error) throw error;

        if (signup.session) {
          await submitRequest(fields, role);
          await window.hcUpgradeSave?.(role, form);

          sessionStorage.removeItem(
            "hc_registration"
          );

          pending(
            "Registration saved successfully. " +
              "Awaiting Master approval."
          );
        } else {
          pending(
            "Email verification is required. " +
              "The registration request is NOT saved yet. " +
              "Verify your email, then sign in " +
              "to complete registration."
          );
        }
      } catch (error) {
        msg(
          "form-error",
          errorMessage(error)
        );
      } finally {
        submitting = false;
        button.disabled = false;
      }
    }
  );

  // Only one login can run; all failure paths restore the button.
  $("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (loginBusy || signingOut) return;
    const form = event.currentTarget;
    const inputs = form.querySelectorAll("input");
    const button = form.querySelector('[type="submit"]');
    loginBusy = true;
    button.disabled = true;
    msg("login-message", "Signing in…");
    try {
      if (!client) throw new Error("Connection unavailable. Reload the page and try again.");
      const {error} = await client.auth.signInWithPassword({
        email: inputs[0].value.trim(), password: inputs[1].value
      });
      if (error) throw error;
      await refreshAccount();
      inputs[1].value = "";
      msg("login-message", "");
    } catch (error) { msg("login-message", errorMessage(error)); }
    finally { loginBusy = false; button.disabled = false; }
  });

  $("refresh-account").onclick = () => {
    refreshAccount().catch(error => {
      alert(errorMessage(error));
    });
  };

  $("logout").onclick = signOut;

  $("year").textContent =
    new Date().getFullYear();

  if (!client) {
    show("login");
    msg(
      "login-message",
      "Supabase library failed to load. " +
        "Check your connection and configuration."
    );
    return;
  }

  client.auth.onAuthStateChange((event, session) => {
    // Never call another auth method inside this callback.
    updateNav(session);
    if (event === "SIGNED_OUT") {
      clearAccount();
      // Cross-tab sign-out must also discard module caches.
      if (!signingOut && location.hash !== "#login") {
        history.replaceState(null, "", "#login");
      }
      return;
    }
    const changed = session?.user?.id !== currentUserId;
    currentUserId = session?.user?.id || null;
    if (!loginBusy && session && !window.hcRecoveryLinkOpening && !["reset-password", "forgot-password"].includes(location.hash.slice(1)) && (event === "INITIAL_SESSION" || (event === "SIGNED_IN" && changed))) {
      setTimeout(() => {
        if (!loginBusy && !signingOut) refreshAccount().catch(error => {
          if ($("session-loading").classList.contains("active")) {
            msg("session-loading-message", errorMessage(error));
            $("session-retry").hidden = false;
          } else {
            show("login");
            msg("login-message", errorMessage(error));
          }
        });
      }, 0);
    } else if (!session && (["dashboard", "pending"].includes(location.hash.slice(1)) || $("session-loading").classList.contains("active"))) {
      show("login");
    }
  });

  const nativeLaunch = window.Capacitor?.isNativePlatform?.() || location.hostname === "localhost" || navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  const launchRoute = location.hash.slice(1);
  const initialPage = window.hcRecoveryLinkOpening ? "reset-password" :
    (nativeLaunch && (!launchRoute || launchRoute === "home") ? "dashboard" : (launchRoute || "home"));
  if (["dashboard", "pending"].includes(initialPage)) {
    document.documentElement.dataset.sessionChecking = "true";
    show("session-loading");
    sessionLoadingTimer = setTimeout(() => {
      if (!$("session-loading").classList.contains("active")) return;
      msg("session-loading-message", "This is taking longer than expected. Check your connection and try again.");
      $("session-retry").hidden = false;
    }, 25000);
  } else if (initialPage === 'register') {
    const savedRole = sessionStorage.getItem('hc_selected_registration_role');
    if (savedRole && Object.prototype.hasOwnProperty.call(roleNames, savedRole)) {
      selectRole(savedRole);
    } else {
      show('choose'); // Never silently default to Student on refresh.
    }
  } else {
    show(initialPage);
  }
})();

