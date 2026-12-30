/* Additive registration details and Supabase password recovery. */
(() => {
  const $ = id => document.getElementById(id);
  const client = () => window.hcClient;
  const status = (id, value) => { if ($(id)) $(id).textContent = value; };
  function childRow(n) {
    const block = document.createElement('fieldset');
    block.className = 'hc-child-row';
    block.innerHTML = `<legend>Child ${n}</legend><label>Student name <input name="hc_child_name_${n}" maxlength="120" required></label><label>Admission number <input name="hc_child_admission_${n}" maxlength="60" required></label><label>Gender <select name="hc_child_gender_${n}" required><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></label><button type="button" class="secondary hc-remove-child">Remove child</button>`;
    block.querySelector('.hc-remove-child').onclick = () => block.remove();
    return block;
  }
  let nextChild = 2;
  // Registration deliberately supports one student per parent request.
  window.hcUpgradeRender = role => {
    document.getElementById('hc-extra-children')?.remove();
  };
  window.hcUpgradeSave = async (role, form) => {
    if (!['parent','student'].includes(role)) return;
    const fd = new FormData(form);
    const children = [];
    if (role === 'parent') {
      children.push({name: String(fd.get('studentName')||'').trim(), admission_number: String(fd.get('childAdmission')||'').trim(), gender: fd.get('childGender')});
      form.querySelectorAll('.hc-child-row').forEach(row => {
        const fields = new FormData();
        row.querySelectorAll('[name]').forEach(el => fields.set(el.name, el.value));
        const suffix = row.querySelector('[name^="hc_child_name_"]').name.split('_').pop();
        children.push({name: String(fields.get('hc_child_name_'+suffix)||'').trim(), admission_number: String(fields.get('hc_child_admission_'+suffix)||'').trim(), gender: fields.get('hc_child_gender_'+suffix)});
      });
    }
    const payload = {gender: role === 'student' ? fd.get('gender') : null, guardian_name: role === 'student' ? String(fd.get('guardianName')||'').trim() : null, guardian_phone: role === 'student' ? String(fd.get('guardianPhone')||'').trim() : null, relationship: String(fd.get('relationship')||''), children};
    const {data: {user}, error: authError} = await client().auth.getUser();
    if (authError || !user) throw new Error('Please sign in to save registration details.');
    const {error} = await client().from('hc_registration_family_details').upsert({user_id:user.id, requested_role:role, details:payload},{onConflict:'user_id'});
    if (error) throw new Error('Registration request saved, but family details could not be saved. Ask Master to run HOSTELCLOUD_FAMILY_UPGRADE.sql. '+error.message);
  };
  const forgot = $('hc-forgot-form');
  forgot?.addEventListener('submit', async e => {
    e.preventDefault(); const button = forgot.querySelector('button'); button.disabled=true;
    status('hc-forgot-status','Sending secure reset link…');
    try {
      const email = new FormData(forgot).get('email').trim();
     const {error} = await client().auth.resetPasswordForEmail(email,{
  redirectTo: 'https://hostel.example.invalid/?hc_recovery=1'
});
      if(error) throw error;
      status('hc-forgot-status','If this email has an account, a reset link will arrive shortly. Check spam too.');
    } catch(err) { status('hc-forgot-status',err.message||'Unable to send reset link.'); }
    finally {button.disabled=false;}
  });
  const reset = $('hc-reset-form');
  let recoveryReady = false;
  const recoveryLinkOpening = Boolean(window.hcRecoveryLinkOpening);
  const displayReset = () => {
    document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === 'reset-password'));
    // Supabase must first process the recovery token before removing it from the URL.
    if (location.hash !== '#reset-password') history.replaceState(null, '', location.pathname + '#reset-password');
    window.hcRecoveryLinkOpening = true;
  };
  if (recoveryLinkOpening) {
    document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === 'reset-password'));
    status('hc-reset-status', 'Verifying your password reset link…');
  }
  client()?.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      recoveryReady = true;
      setTimeout(() => { displayReset(); status('hc-reset-status', 'Link verified. Enter your new password.'); }, 0);
    } else if ((event === 'INITIAL_SESSION' || event === 'SIGNED_IN') && recoveryLinkOpening && session) {
      // Some email templates return a code instead of a token fragment.
      recoveryReady = true;
      setTimeout(() => { displayReset(); status('hc-reset-status', 'Enter your new password.'); }, 0);
    }
  });
  reset?.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(reset), password = String(fd.get('password') || '');
    if (password !== fd.get('confirm')) return status('hc-reset-status', 'Passwords do not match.');
    if (password.length < 8) return status('hc-reset-status', 'Use at least 8 characters.');
    if (!recoveryReady) return status('hc-reset-status', 'This recovery link has not been verified. Request a fresh password reset email.');
    const button = reset.querySelector('button'); button.disabled = true;
    status('hc-reset-status', 'Updating password…');
    try {
      const {data: {session}, error: sessionError} = await client().auth.getSession();
      if (sessionError || !session) throw new Error('Recovery link expired or invalid. Request a new reset email.');
      const {error} = await client().auth.updateUser({password});
      if (error) throw error;
      recoveryReady = false;
      window.hcRecoveryLinkOpening = false;
      await client().auth.signOut({scope:'local'});
      history.replaceState(null, '', location.pathname + '#reset-password');
      document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === 'reset-password'));
      status('hc-reset-status', 'Password updated successfully. Return to Sign In.');
    } catch(err) { status('hc-reset-status', err.message || 'Password update failed.'); }
    finally { button.disabled = false; }
  });
})();
