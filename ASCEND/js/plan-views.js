/* ASCEND — Personalized 30-Day Plan Views & Interactive Modals (LM.PlanViews). */
window.LM = window.LM || {};

(function () {
  const E = LM.esc, I = LM.icon, T = LM.t;

  const ui = {
    expandedProposals: new Set(),
    selectedDayByPlan: {},
    showHistoryByPlan: new Set()
  };

  const MENTOR_META = {
    barrett: { id: 'barrett', accent: 'barrett', nameKey: 'chat.char.barrett.name', specKey: 'plan.spec.barrett', avatar: '/assets/avatars/barrett-portrait.png' },
    chico: { id: 'chico', accent: 'chico', nameKey: 'chat.char.chico.name', specKey: 'plan.spec.chico', avatar: '/assets/avatars/chico-portrait.png' },
    sean: { id: 'sean', accent: 'sean', nameKey: 'chat.char.sean.name', specKey: 'plan.spec.sean', avatar: '/assets/avatars/sean-portrait.jpg' }
  };

  function mentorName(id) {
    const m = MENTOR_META[id];
    return m ? T(m.nameKey) : String(id || '');
  }

  function catLabel(cat) {
    const c = LM.catById && LM.catById(cat);
    if (c && c.id === cat && LM.catLabel) return LM.catLabel(c);
    return T('plan.cat.' + cat);
  }

  function formatDateShort(dateKey) {
    if (!dateKey || !LM.Game || !LM.Game.parseKey) return String(dateKey || '');
    try {
      const dt = LM.Game.parseKey(dateKey);
      return new Intl.DateTimeFormat(LM.I18n.locale(), { day: 'numeric', month: 'short' }).format(dt);
    } catch (e) {
      return String(dateKey);
    }
  }

  function padDay(n) {
    return String(Math.max(1, Number(n) || 1)).padStart(2, '0');
  }

  function mentorChipsHtml(mentorIds) {
    return (mentorIds || []).map(id => {
      const m = MENTOR_META[id];
      if (!m) return '';
      return '<span class="plan-mchip plan-mchip-' + E(m.accent) + '">' +
        '<span class="plan-mdot" aria-hidden="true"></span>' +
        '<span>' + E(T(m.nameKey)) + '</span>' +
      '</span>';
    }).join('');
  }

  function statusBadgeHtml(status) {
    const map = {
      pending: { cls: 'is-pending', key: 'plan.status.pending' },
      approved: { cls: 'is-approved', key: 'plan.status.approved' },
      cancelled: { cls: 'is-cancelled', key: 'plan.status.cancelled' },
      superseded: { cls: 'is-superseded', key: 'plan.status.superseded' },
      active: { cls: 'is-approved', key: 'plan.status.active' },
      paused: { cls: 'is-paused', key: 'plan.status.paused' },
      completed: { cls: 'is-approved', key: 'plan.status.completed' }
    };
    const cfg = map[status] || map.pending;
    return '<span class="plan-status-pill ' + cfg.cls + '">' + E(T(cfg.key)) + '</span>';
  }

  LM.PlanViews = {
    toggleProposalExpanded(proposalId) {
      if (!proposalId) return false;
      if (ui.expandedProposals.has(proposalId)) ui.expandedProposals.delete(proposalId);
      else ui.expandedProposals.add(proposalId);
      return ui.expandedProposals.has(proposalId);
    },

    /* ───────── CHAT HEADER BUTTON ───────── */
    renderChatHeaderBtn(threadId) {
      if (!LM.ChatStore || !LM.ChatStore.isValidThread(threadId)) return '';
      return '<button type="button" class="plan-chat-cta" id="plan-create-btn" data-act="plan-create" data-thread-id="' + E(threadId) + '" aria-label="' + E(T('plan.btn.createAria')) + '">' +
        I('activity', { size: 14 }) +
        '<span>' + E(T('plan.btn.create')) + '</span>' +
      '</button>';
    },

    /* ───────── CHAT PROPOSAL PREVIEW CARD ───────── */
    renderChatProposalCard(msg, threadId) {
      const meta = msg && msg.planMeta;
      const proposal = (meta && meta.proposalId && LM.PlanStore) ? LM.PlanStore.getProposal(meta.proposalId) : null;
      if (!proposal || !proposal.plan) {
        return '<div class="plan-prop-card is-missing">' +
          '<div class="plan-prop-title">' + E((meta && meta.title) || (msg && msg.text) || T('plan.titleDefault')) + '</div>' +
          '<p class="plan-prop-desc">' + E(T('plan.err.proposalUnavailable')) + '</p>' +
        '</div>';
      }

      const plan = proposal.plan;
      const mentors = proposal.participatingMentorIds || plan.participatingMentorIds || ['barrett'];
      const days = Array.isArray(plan.days) ? plan.days : [];
      const expanded = ui.expandedProposals.has(proposal.id);
      const visibleDays = expanded ? days : days.slice(0, 7);
      const avgMins = days.length
        ? Math.round(days.reduce((sum, d) => sum + (Number(d.estimatedTotalDuration != null ? d.estimatedTotalDuration : d.estimatedDurationMinutes) || 0), 0) / days.length)
        : 20;
      const recoveryCount = days.filter(d => d.isRecovery).length;
      const isPending = proposal.status === 'pending';

      const objList = Array.isArray(plan.mainObjectives) && plan.mainObjectives.length
        ? '<ul class="plan-prop-obj">' + plan.mainObjectives.slice(0, 4).map(o => '<li>' + E(o) + '</li>').join('') + '</ul>'
        : '';

      const focusChips = Array.isArray(plan.focusAreas) && plan.focusAreas.length
        ? '<div class="plan-prop-focus">' + plan.focusAreas.slice(0, 6).map(f => '<span class="plan-focus-tag">' + E(f) + '</span>').join('') + '</div>'
        : '';

      const revBanner = proposal.revisionSummary
        ? '<div class="plan-rev-banner"><b>' + E(T('plan.preview.changesLabel')) + ':</b> ' + E(proposal.revisionSummary) + '</div>'
        : '';

      const scheduleRows = visibleDays.map(d => {
        const tCount = Array.isArray(d.tasks) ? d.tasks.length : 0;
        const dMin = Number(d.estimatedTotalDuration != null ? d.estimatedTotalDuration : d.estimatedDurationMinutes) || 0;
        const rightTxt = (d.isRecovery && tCount === 0)
          ? '<span class="plan-day-rest">' + E(T('plan.recoveryDay')) + '</span>'
          : '<span>' + E(T('plan.preview.dayMeta', { tasks: tCount, min: dMin })) + '</span>';
        return '<div class="plan-prop-dayrow' + (d.isRecovery ? ' is-rec' : '') + '">' +
          '<span class="plan-prop-daynum">' + E(T('plan.dayShort', { n: padDay(d.dayNumber) })) + '</span>' +
          '<span class="plan-prop-daytitle">' + E(d.title) + '</span>' +
          '<span class="plan-prop-daymeta">' + rightTxt + '</span>' +
        '</div>';
      }).join('');

      const expandBtn = days.length > 7
        ? '<button type="button" class="plan-prop-expand" data-act="plan-toggle-expand" data-proposal-id="' + E(proposal.id) + '">' +
            E(expanded ? T('plan.preview.collapseDays') : T('plan.preview.showAllDays', { n: days.length })) +
          '</button>'
        : '';

      const actionsHtml = isPending
        ? '<div class="plan-prop-actions">' +
            '<button type="button" class="btn plan-approve-btn" data-act="plan-approve" data-proposal-id="' + E(proposal.id) + '">' + I('check', { size: 15 }) + ' <span>' + E(T('plan.btn.approve')) + '</span></button>' +
            '<div class="plan-prop-subacts">' +
              '<button type="button" class="btn ghost sm" data-act="plan-request-changes" data-proposal-id="' + E(proposal.id) + '" data-thread-id="' + E(threadId || proposal.threadId) + '">' + E(T('plan.btn.requestChanges')) + '</button>' +
              '<button type="button" class="btn ghost sm danger-txt" data-act="plan-cancel-proposal" data-proposal-id="' + E(proposal.id) + '">' + E(T('common.cancel')) + '</button>' +
            '</div>' +
          '</div>'
        : (proposal.status === 'approved'
            ? '<div class="plan-prop-done-links">' +
                '<a class="btn sm" href="#/home">' + E(T('plan.btn.goHome')) + '</a>' +
                '<a class="btn ghost sm" href="#/progress">' + E(T('plan.btn.fullPlan')) + '</a>' +
              '</div>'
            : '');

      return '<div class="plan-prop-card status-' + E(proposal.status) + '" data-proposal-id="' + E(proposal.id) + '">' +
        '<div class="plan-prop-top">' +
          '<span class="plan-duration-tag">' + E(T('plan.daysTag')) + '</span>' +
          statusBadgeHtml(proposal.status) +
        '</div>' +
        '<h3 class="plan-prop-title">' + E(plan.title) + '</h3>' +
        (plan.description ? '<p class="plan-prop-desc">' + E(plan.description) + '</p>' : '') +
        '<div class="plan-prop-mentors">' + mentorChipsHtml(mentors) + '</div>' +
        revBanner +
        '<div class="plan-prop-kpis">' +
          '<div><b>' + E(String(plan.totalTasksCount || days.reduce((s, d) => s + (d.tasks ? d.tasks.length : 0), 0))) + '</b><span>' + E(T('plan.preview.totalTasks')) + '</span></div>' +
          '<div><b>~' + E(String(avgMins)) + ' ' + E(T('plan.minUnit')) + '</b><span>' + E(T('plan.preview.avgDay')) + '</span></div>' +
          '<div><b>' + E(String(recoveryCount)) + '</b><span>' + E(T('plan.preview.recoveryDays')) + '</span></div>' +
        '</div>' +
        objList +
        focusChips +
        '<div class="plan-prop-sched-hd">' + E(T('plan.preview.scheduleTitle')) + '</div>' +
        '<div class="plan-prop-sched">' + scheduleRows + '</div>' +
        expandBtn +
        actionsHtml +
      '</div>';
    },

    /* ───────── PLAN CREATION MODAL ───────── */
    openCreateSheet(threadId) {
      const tid = threadId || 'barrett';
      const mentors = LM.ChatAPI ? LM.ChatAPI.getThreadParticipatingMentors(tid) : ['barrett'];
      const activePlan = LM.PlanStore ? LM.PlanStore.getActivePlan() : null;
      const missingFromActive = activePlan
        ? mentors.filter(m => (activePlan.participatingMentorIds || []).indexOf(m) < 0)
        : [];
      const overlapsActive = activePlan
        ? mentors.some(m => (activePlan.participatingMentorIds || []).indexOf(m) >= 0)
        : false;

      let activeNoticeHtml = '';
      let defaultOpMode = 'new';
      if (activePlan) {
        if (missingFromActive.length > 0 && !overlapsActive) {
          defaultOpMode = 'add_mentor';
        } else if (overlapsActive) {
          defaultOpMode = 'revise_active';
        } else {
          defaultOpMode = 'replace';
        }
        const addNames = missingFromActive.map(mentorName).join(', ');
        activeNoticeHtml = '<div class="plan-active-banner">' +
          '<div class="plan-active-banner-t">' + I('info', { size: 15 }) + ' <span>' + E(T('plan.create.activeExistsTitle', { title: activePlan.title })) + '</span></div>' +
          '<div class="plan-op-modes" id="plan-op-modes">' +
            (missingFromActive.length > 0
              ? '<button type="button" class="plan-op-btn' + (defaultOpMode === 'add_mentor' ? ' on' : '') + '" data-op="add_mentor">' + E(T('plan.create.modeAddMentor', { mentors: addNames })) + '</button>'
              : '') +
            (overlapsActive
              ? '<button type="button" class="plan-op-btn' + (defaultOpMode === 'revise_active' ? ' on' : '') + '" data-op="revise_active">' + E(T('plan.create.modeReviseActive')) + '</button>'
              : '') +
            '<button type="button" class="plan-op-btn' + (defaultOpMode === 'replace' ? ' on' : '') + '" data-op="replace">' + E(T('plan.create.modeReplace')) + '</button>' +
          '</div>' +
        '</div>';
      }

      const mentorSpecRows = mentors.map(id => {
        const m = MENTOR_META[id];
        return '<div class="plan-mscope-item">' +
          '<span class="plan-mchip plan-mchip-' + E(m.accent) + '"><span class="plan-mdot"></span>' + E(T(m.nameKey)) + '</span>' +
          '<span class="plan-mscope-txt">' + E(T(m.specKey)) + '</span>' +
        '</div>';
      }).join('');

      const html =
        '<div class="plan-sheet">' +
          '<div class="plan-mscope-box">' +
            '<div class="plan-mscope-hd">' + E(T('plan.create.mentorsHeading')) + '</div>' +
            mentorSpecRows +
          '</div>' +
          activeNoticeHtml +
          '<label class="field">' +
            '<span>' + E(T('plan.create.goalLabel')) + '</span>' +
            '<textarea class="input plan-goal-in" id="plan-goal-input" rows="4" maxlength="2000" placeholder="' + E(T('plan.create.goalPlaceholder')) + '"></textarea>' +
          '</label>' +
          '<div class="plan-photo-sec">' +
            '<div class="plan-photo-hd">' +
              '<span>' + E(T('plan.create.photosLabel')) + '</span>' +
              '<small>' + E(T('plan.create.photosOptional')) + '</small>' +
            '</div>' +
            '<input type="file" id="plan-photo-input" accept="image/jpeg,image/png,image/webp" multiple hidden>' +
            '<button type="button" class="btn ghost sm" id="plan-photo-pick">' + I('camera', { size: 15 }) + ' <span>' + E(T('plan.create.photosPick')) + '</span></button>' +
            '<div class="plan-photo-thumbs" id="plan-photo-thumbs"></div>' +
            '<label class="chat-attach-consent plan-consent-row" id="plan-consent-wrap" hidden>' +
              '<input type="checkbox" id="plan-photo-consent">' +
              '<span>' + E(T('plan.create.photosConsent')) + '</span>' +
            '</label>' +
          '</div>' +
          '<details class="plan-opt-details">' +
            '<summary>' + E(T('plan.create.moreDetails')) + '</summary>' +
            '<div class="plan-opt-grid">' +
              '<label class="field"><span>' + E(T('plan.pref.experience')) + '</span>' +
                '<select class="input" id="plan-pref-exp">' +
                  '<option value="">' + E(T('plan.pref.any')) + '</option>' +
                  '<option value="beginner">' + E(T('plan.pref.expBeginner')) + '</option>' +
                  '<option value="intermediate">' + E(T('plan.pref.expIntermediate')) + '</option>' +
                  '<option value="advanced">' + E(T('plan.pref.expAdvanced')) + '</option>' +
                '</select>' +
              '</label>' +
              '<label class="field"><span>' + E(T('plan.pref.dailyTime')) + '</span>' +
                '<select class="input" id="plan-pref-time">' +
                  '<option value="">' + E(T('plan.pref.any')) + '</option>' +
                  '<option value="10">10 ' + E(T('plan.minUnit')) + '</option>' +
                  '<option value="20">20 ' + E(T('plan.minUnit')) + '</option>' +
                  '<option value="30">30 ' + E(T('plan.minUnit')) + '</option>' +
                  '<option value="45">45 ' + E(T('plan.minUnit')) + '</option>' +
                  '<option value="60">60 ' + E(T('plan.minUnit')) + '</option>' +
                '</select>' +
              '</label>' +
              '<label class="field"><span>' + E(T('plan.pref.priorities')) + '</span><input class="input" id="plan-pref-prio" maxlength="300" placeholder="' + E(T('plan.pref.prioritiesPh')) + '"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.preferences')) + '</span><input class="input" id="plan-pref-prefs" maxlength="300" placeholder="' + E(T('plan.pref.preferencesPh')) + '"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.routine')) + '</span><input class="input" id="plan-pref-routine" maxlength="300" placeholder="' + E(T('plan.pref.routinePh')) + '"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.limitations')) + '</span><input class="input" id="plan-pref-limits" maxlength="300" placeholder="' + E(T('plan.pref.limitationsPh')) + '"></label>' +
            '</div>' +
          '</details>' +
          '<div id="plan-form-err"></div>' +
          '<button type="button" class="btn plan-submit-btn" id="plan-submit-btn">' +
            '<span id="plan-submit-lbl">' + E(T('plan.btn.generate')) + '</span>' +
          '</button>' +
          '<p class="note">' + E(T('plan.create.approvalNote')) + '</p>' +
        '</div>';

      LM.sheet(T('plan.create.title'), html, body => {
        let opMode = defaultOpMode;
        const photos = [];
        let submitting = false;

        const opBtns = body.querySelectorAll('.plan-op-btn');
        opBtns.forEach(btn => {
          btn.addEventListener('click', () => {
            opMode = btn.dataset.op;
            opBtns.forEach(b => b.classList.toggle('on', b === btn));
          });
        });

        const fileIn = body.querySelector('#plan-photo-input');
        const pickBtn = body.querySelector('#plan-photo-pick');
        const thumbsEl = body.querySelector('#plan-photo-thumbs');
        const consentWrap = body.querySelector('#plan-consent-wrap');
        const consentCb = body.querySelector('#plan-photo-consent');
        const errBox = body.querySelector('#plan-form-err');
        const submitBtn = body.querySelector('#plan-submit-btn');
        const submitLbl = body.querySelector('#plan-submit-lbl');

        function showErr(txt) {
          errBox.innerHTML = txt ? '<div class="err">' + E(txt) + '</div>' : '';
        }

        function renderThumbs() {
          thumbsEl.innerHTML = photos.map((p, idx) =>
            '<div class="plan-thumb-item">' +
              '<img src="' + E(p.previewUrl) + '" alt="">' +
              '<button type="button" class="plan-thumb-rm" data-rm-idx="' + idx + '" aria-label="' + E(T('chat.attach.removeAria')) + '">' + I('x', { size: 12 }) + '</button>' +
            '</div>'
          ).join('');
          consentWrap.hidden = photos.length === 0;
          if (!photos.length) consentCb.checked = false;
        }

        thumbsEl.addEventListener('click', e => {
          const rm = e.target.closest('[data-rm-idx]');
          if (!rm) return;
          const idx = Number(rm.dataset.rmIdx);
          if (idx >= 0 && idx < photos.length) {
            photos.splice(idx, 1);
            renderThumbs();
          }
        });

        pickBtn.addEventListener('click', () => {
          if (photos.length >= 3) {
            showErr(T('plan.err.maxPhotos'));
            return;
          }
          fileIn.click();
        });

        fileIn.addEventListener('change', async () => {
          const files = Array.from(fileIn.files || []);
          fileIn.value = '';
          showErr('');
          for (let i = 0; i < files.length; i += 1) {
            if (photos.length >= 3) {
              showErr(T('plan.err.maxPhotos'));
              break;
            }
            const res = await LM.ChatAPI.readAndValidateImageFile(files[i]);
            if (!res.ok) {
              showErr(res.error);
              break;
            }
            photos.push(res.attachment);
          }
          renderThumbs();
        });

        submitBtn.addEventListener('click', async () => {
          if (submitting || (LM.ChatAPI && LM.ChatAPI.isPlanBusy(tid))) return;
          const goal = body.querySelector('#plan-goal-input').value.trim();
          if (!goal || goal.length < 3) {
            showErr(T('plan.err.emptyGoal'));
            return;
          }
          if (photos.length > 0 && !consentCb.checked) {
            showErr(T('chat.attach.errConsent'));
            return;
          }

          showErr('');
          submitting = true;
          submitBtn.disabled = true;
          submitBtn.setAttribute('aria-busy', 'true');
          submitLbl.textContent = T('plan.create.generating');

          const preferences = {
            experienceLevel: body.querySelector('#plan-pref-exp').value || '',
            dailyTimeMinutes: body.querySelector('#plan-pref-time').value ? Number(body.querySelector('#plan-pref-time').value) : null,
            priorities: body.querySelector('#plan-pref-prio').value.trim(),
            personalPreferences: body.querySelector('#plan-pref-prefs').value.trim(),
            currentRoutine: body.querySelector('#plan-pref-routine').value.trim(),
            limitations: body.querySelector('#plan-pref-limits').value.trim()
          };

          let res;
          if (activePlan && (opMode === 'add_mentor' || opMode === 'revise_active')) {
            res = await LM.ChatAPI.revisePersonalPlan({
              threadId: tid,
              participatingMentorIds: opMode === 'add_mentor' ? activePlan.participatingMentorIds : mentors,
              addMentors: opMode === 'add_mentor' ? missingFromActive : [],
              targetPlanId: activePlan.id,
              isActivePlanRevision: true,
              changeRequest: goal,
              images: photos,
              explicitConsent: photos.length > 0 ? consentCb.checked : undefined
            });
          } else {
            res = await LM.ChatAPI.generatePersonalPlan({
              threadId: tid,
              participatingMentorIds: mentors,
              goalDescription: goal,
              preferences: preferences,
              images: photos,
              explicitConsent: photos.length > 0 ? consentCb.checked : undefined,
              mode: opMode === 'replace' ? 'replace' : 'new'
            });
          }

          submitting = false;
          if (!res || !res.ok) {
            submitBtn.disabled = false;
            submitBtn.removeAttribute('aria-busy');
            submitLbl.textContent = T('plan.btn.generate');
            showErr((res && res.error && res.error.message) || T('plan.err.generateFail'));
            return;
          }

          LM.closeSheet();
          if (LM.ChatViews && LM.ChatViews.refreshFeed) LM.ChatViews.refreshFeed(tid);
          LM.toast('<span class="tx">' + E(T('plan.toast.proposalReady')) + '</span>');
        });
      });
    },

    /* ───────── REQUEST CHANGES / MODIFY ACTIVE PLAN MODAL ───────── */
    openReviseSheet(opts) {
      opts = opts || {};
      const proposal = opts.proposalId && LM.PlanStore ? LM.PlanStore.getProposal(opts.proposalId) : null;
      const activePlan = opts.planId && LM.PlanStore
        ? LM.PlanStore.getPlanById(opts.planId)
        : (LM.PlanStore ? LM.PlanStore.getActivePlan() : null);
      const isActiveRev = Boolean(!proposal && activePlan);
      const targetTid = opts.threadId || (proposal && proposal.threadId) || (activePlan && activePlan.threadId) || 'barrett';
      const threadMentors = LM.ChatAPI ? LM.ChatAPI.getThreadParticipatingMentors(targetTid) : ['barrett'];

      let scopeNote = '';
      if (isActiveRev && activePlan) {
        const otherMentors = (activePlan.participatingMentorIds || []).filter(m => threadMentors.indexOf(m) < 0);
        if (otherMentors.length > 0) {
          scopeNote = T('plan.revise.partialScopeNote', {
            editing: threadMentors.map(mentorName).join(', '),
            preserved: otherMentors.map(mentorName).join(', ')
          });
        } else {
          scopeNote = T('plan.revise.activeScopeNote', { mentors: threadMentors.map(mentorName).join(', ') });
        }
      } else {
        scopeNote = T('plan.revise.draftScopeNote', { mentors: threadMentors.map(mentorName).join(', ') });
      }

      const html =
        '<div class="plan-sheet">' +
          '<div class="plan-prop-mentors">' + mentorChipsHtml(threadMentors) + '</div>' +
          '<p class="plan-revise-note">' + E(scopeNote) + '</p>' +
          '<label class="field">' +
            '<span>' + E(T('plan.revise.label')) + '</span>' +
            '<textarea class="input plan-goal-in" id="plan-revise-input" rows="4" maxlength="1500" placeholder="' + E(T('plan.revise.placeholder')) + '"></textarea>' +
          '</label>' +
          '<details class="plan-opt-details">' +
            '<summary>' + E(T('plan.create.moreDetails')) + '</summary>' +
            '<div class="plan-opt-grid">' +
              '<label class="field"><span>' + E(T('plan.pref.experience')) + '</span><select class="input" id="plan-revise-exp"><option value="">' + E(T('plan.pref.any')) + '</option><option value="beginner">' + E(T('plan.pref.expBeginner')) + '</option><option value="intermediate">' + E(T('plan.pref.expIntermediate')) + '</option><option value="advanced">' + E(T('plan.pref.expAdvanced')) + '</option></select></label>' +
              '<label class="field"><span>' + E(T('plan.pref.dailyTime')) + '</span><select class="input" id="plan-revise-time"><option value="">' + E(T('plan.pref.any')) + '</option><option value="10">10 ' + E(T('plan.minUnit')) + '</option><option value="20">20 ' + E(T('plan.minUnit')) + '</option><option value="30">30 ' + E(T('plan.minUnit')) + '</option><option value="45">45 ' + E(T('plan.minUnit')) + '</option><option value="60">60 ' + E(T('plan.minUnit')) + '</option></select></label>' +
              '<label class="field"><span>' + E(T('plan.pref.priorities')) + '</span><input class="input" id="plan-revise-prio" maxlength="300"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.preferences')) + '</span><input class="input" id="plan-revise-prefs" maxlength="300"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.routine')) + '</span><input class="input" id="plan-revise-routine" maxlength="300"></label>' +
              '<label class="field"><span>' + E(T('plan.pref.limitations')) + '</span><input class="input" id="plan-revise-limits" maxlength="300"></label>' +
            '</div>' +
          '</details>' +
          '<div class="plan-quick-chips" id="plan-rev-chips">' +
            ['plan.revise.chipLighter', 'plan.revise.chipShorter', 'plan.revise.chipMoreCare', 'plan.revise.chipMoreStyle'].map(k =>
              '<button type="button" class="chat-chip" data-chip-txt="' + E(T(k)) + '">' + E(T(k)) + '</button>'
            ).join('') +
          '</div>' +
          '<div id="plan-revise-err"></div>' +
          '<button type="button" class="btn plan-submit-btn" id="plan-revise-submit">' +
            '<span id="plan-revise-lbl">' + E(T('plan.revise.submit')) + '</span>' +
          '</button>' +
        '</div>';

      LM.sheet(T(isActiveRev ? 'plan.revise.titleActive' : 'plan.revise.titleDraft'), html, body => {
        let busy = false;
        const inp = body.querySelector('#plan-revise-input');
        const errBox = body.querySelector('#plan-revise-err');
        const btn = body.querySelector('#plan-revise-submit');
        const lbl = body.querySelector('#plan-revise-lbl');

        body.querySelector('#plan-rev-chips').addEventListener('click', e => {
          const ch = e.target.closest('[data-chip-txt]');
          if (!ch) return;
          inp.value = inp.value ? (inp.value.trim() + '. ' + ch.dataset.chipTxt) : ch.dataset.chipTxt;
          inp.focus();
        });

        btn.addEventListener('click', async () => {
          if (busy || (LM.ChatAPI && LM.ChatAPI.isPlanBusy(targetTid))) return;
          const req = inp.value.trim();
          if (!req || req.length < 3) {
            errBox.innerHTML = '<div class="err">' + E(T('plan.err.emptyChanges')) + '</div>';
            return;
          }
          errBox.innerHTML = '';
          busy = true;
          btn.disabled = true;
          btn.setAttribute('aria-busy', 'true');
          lbl.textContent = T('plan.revise.working');

          const res = await LM.ChatAPI.revisePersonalPlan({
            threadId: targetTid,
            proposalId: proposal ? proposal.id : null,
            targetPlanId: activePlan ? activePlan.id : null,
            isActivePlanRevision: isActiveRev,
            participatingMentorIds: threadMentors,
            changeRequest: req,
            preferences: {
              experienceLevel: body.querySelector('#plan-revise-exp').value || '',
              dailyTimeMinutes: body.querySelector('#plan-revise-time').value ? Number(body.querySelector('#plan-revise-time').value) : null,
              priorities: body.querySelector('#plan-revise-prio').value.trim(),
              personalPreferences: body.querySelector('#plan-revise-prefs').value.trim(),
              currentRoutine: body.querySelector('#plan-revise-routine').value.trim(),
              limitations: body.querySelector('#plan-revise-limits').value.trim()
            }
          });

          busy = false;
          if (!res || !res.ok) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            lbl.textContent = T('plan.revise.submit');
            errBox.innerHTML = '<div class="err">' + E((res && res.error && res.error.message) || T('plan.err.reviseFail')) + '</div>';
            return;
          }

          LM.closeSheet();
          if (LM.ChatViews && LM.ChatViews.refreshFeed) LM.ChatViews.refreshFeed(targetTid);
          LM.toast('<span class="tx">' + E(T('plan.toast.revisionReady')) + '</span>');
        });
      });
    },

    /* ───────── APPROVAL WITH ACTIVE-PLAN CONFLICT CONFIRMATION ───────── */
    async handleApproveProposal(proposalId) {
      if (!LM.PlanStore || !proposalId) return;
      const res = LM.PlanStore.approveProposal(proposalId);
      if (res && res.conflict && res.activePlan) {
        const ok = await LM.confirm({
          title: T('plan.conflict.title'),
          text: E(T('plan.conflict.body', { title: res.activePlan.title })),
          ok: T('plan.conflict.replaceBtn')
        });
        if (!ok) return;
        const replaced = LM.PlanStore.approveProposal(proposalId, { forceReplace: true });
        if (replaced && replaced.ok) {
          LM.toast('<span class="tx">' + E(T('plan.toast.activated')) + '</span>');
        }
        return;
      }
      if (res && res.ok) {
        const key = res.mode === 'updated' ? 'plan.toast.updated' : 'plan.toast.activated';
        LM.toast('<span class="tx">' + E(T(key)) + '</span>');
      }
    },

    /* ───────── TASK DETAIL MODAL ───────── */
    openTaskSheet(planId, dayNumber, taskId) {
      if (!LM.PlanStore) return;
      const plan = LM.PlanStore.getPlanById(planId);
      const day = LM.PlanStore.getDayByNumber(plan, dayNumber);
      const task = day && (day.tasks || []).find(t => t.id === taskId);
      if (!plan || !day || !task) return;

      const curDay = LM.PlanStore.getCurrentDayNumber(plan);
      const isFuture = Number(dayNumber) > curDay;
      const isDone = task.completionStatus === 'completed';
      const guide = task.linkedExerciseId && LM.Game && LM.Game.guideById ? LM.Game.guideById(task.linkedExerciseId) : null;

      const stepsHtml = Array.isArray(task.instructions) && task.instructions.length
        ? '<ol class="plan-task-steps">' + task.instructions.map(st => '<li>' + E(st) + '</li>').join('') + '</ol>'
        : '';

      const guideBtnHtml = guide
        ? '<button type="button" class="btn ghost plan-task-guide-btn" data-open-guide="' + E(guide.id) + '">' +
            I('guides', { size: 15 }) + ' <span>' + E(T('plan.task.openGuide', { name: LM.guideTitle(guide) })) + '</span>' +
          '</button>'
        : '';

      const actionBtnHtml = plan.status === 'active'
        ? (isFuture
            ? '<div class="plan-future-note">' + I('lock', { size: 14 }) + ' <span>' + E(T('plan.task.futureReadonly')) + '</span></div>'
            : '<button type="button" class="btn plan-task-complete-btn' + (isDone ? ' is-done' : '') + '" id="plan-sheet-toggle">' +
                I('check', { size: 15 }) + ' <span>' + E(isDone ? T('plan.task.markPending') : T('plan.task.markDone')) + '</span>' +
              '</button>')
        : '';

      const html =
        '<div class="plan-task-sheet">' +
          '<div class="plan-task-sheet-meta">' +
            '<span class="plan-day-tag">' + E(T('plan.dayShort', { n: padDay(dayNumber) })) + '</span>' +
            '<span class="plan-mchip plan-mchip-' + E(task.mentorId) + '"><span class="plan-mdot"></span>' + E(mentorName(task.mentorId)) + '</span>' +
            '<span class="plan-cat-tag">' + E(catLabel(task.category)) + '</span>' +
            '<span class="plan-min-tag">' + E(task.estimatedDuration) + ' ' + E(T('plan.minUnit')) + '</span>' +
          '</div>' +
          '<h3 class="plan-task-sheet-title">' + E(task.title) + '</h3>' +
          (task.description ? '<p class="plan-task-sheet-desc">' + E(task.description) + '</p>' : '') +
          stepsHtml +
          '<div class="plan-task-sheet-acts">' +
            guideBtnHtml +
            actionBtnHtml +
          '</div>' +
        '</div>';

      LM.sheet(T('plan.task.detailTitle'), html, body => {
        const guideBtn = body.querySelector('[data-open-guide]');
        if (guideBtn) {
          guideBtn.addEventListener('click', () => {
            const gid = guideBtn.dataset.openGuide;
            LM.closeSheet();
            location.hash = '#/guide/' + gid;
          });
        }
        const toggleBtn = body.querySelector('#plan-sheet-toggle');
        if (toggleBtn) {
          toggleBtn.addEventListener('click', () => {
            LM.PlanStore.toggleTask(plan.id, Number(dayNumber), task.id);
            LM.closeSheet();
          });
        }
      });
    },

    /* ───────── TASK ROW RENDERER (HOME & TASKS) ───────── */
    renderTaskItemHtml(plan, day, task, opts) {
      opts = opts || {};
      const isDone = task.completionStatus === 'completed';
      const readonly = Boolean(opts.readonly);
      const toggleBtn = readonly
        ? '<span class="chk plan-chk-ro" aria-hidden="true">' + I('check') + '</span>'
        : '<button type="button" class="plan-task-chk" data-act="plan-task-toggle" data-plan-id="' + E(plan.id) + '" data-day="' + E(String(day.dayNumber)) + '" data-task-id="' + E(task.id) + '" aria-pressed="' + isDone + '" aria-label="' + E(task.title) + '">' +
            '<span class="chk">' + I('check') + '</span>' +
          '</button>';

      return '<div class="task plan-task-row' + (isDone ? ' done' : '') + '">' +
        toggleBtn +
        '<button type="button" class="plan-task-open grow" data-act="plan-task-open" data-plan-id="' + E(plan.id) + '" data-day="' + E(String(day.dayNumber)) + '" data-task-id="' + E(task.id) + '">' +
          '<span class="t">' + E(task.title) + '</span>' +
          '<span class="plan-task-submeta">' +
            '<span class="plan-mchip-mini plan-mchip-' + E(task.mentorId) + '"><span class="plan-mdot"></span>' + E(mentorName(task.mentorId)) + '</span>' +
            '<span class="plan-cat-mini">' + E(catLabel(task.category)) + '</span>' +
            '<span class="plan-min-mini">' + E(task.estimatedDuration) + ' ' + E(T('plan.minUnit')) + '</span>' +
          '</span>' +
        '</button>' +
        (task.linkedExerciseId ? '<a class="plan-task-guide-ico" href="#/guide/' + E(task.linkedExerciseId) + '" aria-label="' + E(T('tasks.guideBadge')) + '">' + I('chevron') + '</a>' : '') +
      '</div>';
    },

    /* ───────── HOME DASHBOARD PLAN CARD ───────── */
    renderHomePlanCard() {
      if (!LM.PlanStore) return '';
      const plan = LM.PlanStore.getActivePlan();
      if (!plan) return '';
      const day = LM.PlanStore.getCurrentDay(plan);
      if (!day) return '';
      const stats = LM.PlanStore.getPlanStats(plan);
      const tasks = Array.isArray(day.tasks) ? day.tasks : [];
      const doneCount = tasks.filter(t => t.completionStatus === 'completed').length;
      const isAllDone = tasks.length > 0 && doneCount === tasks.length;

      let bodyHtml = '';
      if (day.isRecovery && tasks.length === 0) {
        bodyHtml = '<div class="plan-recovery-box">' +
          '<div class="plan-recovery-title">' + E(T('plan.recoveryDay')) + '</div>' +
          '<p class="plan-recovery-desc">' + E(day.description || T('plan.recoveryDesc')) + '</p>' +
        '</div>';
      } else {
        bodyHtml = '<div class="tasklist">' +
          tasks.map(t => this.renderTaskItemHtml(plan, day, t, { readonly: false })).join('') +
        '</div>';
      }

      const celebHtml = isAllDone
        ? '<div class="plan-day-complete-banner">' + I('check', { size: 15 }) + ' <span>' + E(T('plan.home.dayComplete')) + '</span></div>'
        : '';

      return '<div class="card tasks tasks-focal plan-home-card">' +
        '<div class="plan-home-top">' +
          '<div class="plan-home-badges">' +
            '<span class="plan-day-pill">' + E(T('plan.dayBadge', { cur: padDay(day.dayNumber), total: 30 })) + '</span>' +
            '<span class="plan-pct-pill">' + E(stats.overallPct + '%') + '</span>' +
          '</div>' +
          '<div class="plan-home-mentors">' + mentorChipsHtml(plan.participatingMentorIds) + '</div>' +
        '</div>' +
        '<div class="top"><b>' + E(T('home.tasksTitle')) + ' · ' + E(day.title) + '</b><span class="c">' + doneCount + ' / ' + tasks.length + '</span></div>' +
        '<div class="plan-overall-bar" title="' + E(plan.title) + '"><i style="width:' + stats.overallPct + '%"></i></div>' +
        celebHtml +
        bodyHtml +
        '<div class="plan-home-links">' +
          '<a class="btn pill tasks-cta" href="#/tasks">' + E(T('home.viewAllTasks')) + ' ' + I('arrow') + '</a>' +
          '<a class="btn ghost pill tasks-cta" href="#/progress">' + E(T('plan.btn.fullPlan')) + '</a>' +
        '</div>' +
      '</div>';
    },

    /* ───────── TASKS SCREEN PLAN CARD ───────── */
    renderTasksPlanCard() {
      if (!LM.PlanStore) return '';
      const plan = LM.PlanStore.getActivePlan();
      if (!plan) return '';
      const day = LM.PlanStore.getCurrentDay(plan);
      if (!day) return '';
      const stats = LM.PlanStore.getPlanStats(plan);
      const tasks = Array.isArray(day.tasks) ? day.tasks : [];
      const doneCount = tasks.filter(t => t.completionStatus === 'completed').length;

      const listHtml = (day.isRecovery && !tasks.length)
        ? '<div class="plan-recovery-box"><div class="plan-recovery-title">' + E(T('plan.recoveryDay')) + '</div><p class="plan-recovery-desc">' + E(day.description || T('plan.recoveryDesc')) + '</p></div>'
        : '<div class="tasklist tasklist-full">' + tasks.map(t => this.renderTaskItemHtml(plan, day, t, { readonly: false })).join('') + '</div>';

      return '<div class="card tasks tasks-focal plan-home-card">' +
        '<div class="plan-home-top">' +
          '<div class="plan-home-badges">' +
            '<span class="plan-day-pill">' + E(T('plan.dayBadge', { cur: padDay(day.dayNumber), total: 30 })) + '</span>' +
            '<span class="plan-pct-pill">' + E(stats.overallPct + '%') + '</span>' +
          '</div>' +
          '<div class="plan-home-mentors">' + mentorChipsHtml(plan.participatingMentorIds) + '</div>' +
        '</div>' +
        '<div class="top"><b>' + E(day.title) + '</b><span class="c">' + doneCount + ' / ' + tasks.length + '</span></div>' +
        (day.description ? '<p class="plan-tasks-daydesc">' + E(day.description) + '</p>' : '') +
        listHtml +
        '<div class="plan-home-links">' +
          '<a class="btn ghost pill tasks-cta" href="#/progress">' + E(T('plan.btn.fullPlan')) + ' ' + I('arrow') + '</a>' +
          '<a class="btn ghost pill tasks-cta" href="#/progress/history">' + E(T('tasks.historyLink')) + '</a>' +
        '</div>' +
      '</div>';
    },

    /* ───────── PROGRESS TAB 30-DAY CALENDAR & OVERVIEW ───────── */
    selectProgressDay(planId, dayNum) {
      ui.selectedDayByPlan[planId] = Math.max(1, Math.min(30, Number(dayNum) || 1));
    },

    togglePlanHistory(planId) {
      if (ui.showHistoryByPlan.has(planId)) ui.showHistoryByPlan.delete(planId);
      else ui.showHistoryByPlan.add(planId);
    },

    renderProgressPlanSection() {
      if (!LM.PlanStore) return '';
      const plan = LM.PlanStore.getLatestPlan();
      if (!plan) return '';

      const stats = LM.PlanStore.getPlanStats(plan);
      const selectedNum = ui.selectedDayByPlan[plan.id] || stats.currentDayNumber;
      const selDay = LM.PlanStore.getDayByNumber(plan, selectedNum) || plan.days[0];
      const isFuture = selDay && selDay.dayNumber > stats.currentDayNumber;
      const histOpen = ui.showHistoryByPlan.has(plan.id);
      const historyLog = Array.isArray(plan.historyLog) ? plan.historyLog : [];

      const calendarTiles = (plan.days || []).map(d => {
        const tCount = Array.isArray(d.tasks) ? d.tasks.length : 0;
        const doneN = Array.isArray(d.tasks) ? d.tasks.filter(t => t.completionStatus === 'completed').length : 0;
        const isCurrent = d.dayNumber === stats.currentDayNumber && plan.status === 'active';
        const isDone = d.completionStatus === 'completed' || (tCount > 0 && doneN === tCount);
        const isRec = Boolean(d.isRecovery && tCount === 0);
        const isPast = plan.status === 'completed' || Number(d.dayNumber) < stats.currentDayNumber;
        const isSelected = selDay && d.dayNumber === selDay.dayNumber;
        const cls = [
          'plan-cal-tile',
          isDone ? 'is-completed' : (isCurrent ? 'is-current' : (isRec ? 'is-recovery' : (isPast ? 'is-incomplete' : 'is-upcoming'))),
          isSelected ? 'is-selected' : ''
        ].filter(Boolean).join(' ');
        const sub = isRec ? T('plan.cal.rest') : (tCount ? (doneN + '/' + tCount) : '0');
        return '<button type="button" class="' + cls + '" data-act="plan-select-day" data-plan-id="' + E(plan.id) + '" data-day="' + E(String(d.dayNumber)) + '" aria-pressed="' + isSelected + '">' +
          '<span class="plan-cal-n">' + E(padDay(d.dayNumber)) + '</span>' +
          '<span class="plan-cal-sub">' + E(sub) + '</span>' +
        '</button>';
      }).join('');

      const selTasks = (selDay && Array.isArray(selDay.tasks)) ? selDay.tasks : [];
      const selDetailBody = (selDay && selDay.isRecovery && !selTasks.length)
        ? '<div class="plan-recovery-box"><div class="plan-recovery-title">' + E(T('plan.recoveryDay')) + '</div><p class="plan-recovery-desc">' + E(selDay.description || T('plan.recoveryDesc')) + '</p></div>'
        : '<div class="tasklist">' + selTasks.map(t => this.renderTaskItemHtml(plan, selDay, t, { readonly: isFuture || plan.status !== 'active' })).join('') + '</div>';

      const histHtml = historyLog.length
        ? '<div class="plan-hist-wrap">' +
            '<button type="button" class="plan-hist-toggle" data-act="plan-toggle-history" data-plan-id="' + E(plan.id) + '">' +
              E(T('plan.progress.versionLog', { v: plan.version || 1, n: historyLog.length })) +
            '</button>' +
            (histOpen
              ? '<div class="plan-hist-list">' + historyLog.map(h =>
                  '<div class="plan-hist-row">' +
                    '<span class="plan-hist-ver">v' + E(String(h.prevVersion)) + ' → v' + E(String(h.newVersion)) + '</span>' +
                    '<span class="plan-hist-date">' + E(formatDateShort(h.date)) + '</span>' +
                    '<span class="plan-hist-sum">' + E(h.summary) + '</span>' +
                  '</div>'
                ).join('') + '</div>'
              : '') +
          '</div>'
        : '';

      const pauseResumeBtn = plan.status === 'active'
        ? '<button type="button" class="btn ghost sm" data-act="plan-pause" data-plan-id="' + E(plan.id) + '">' + E(T('plan.btn.pause')) + '</button>'
        : (plan.status === 'paused'
            ? '<button type="button" class="btn sm" data-act="plan-resume" data-plan-id="' + E(plan.id) + '">' + E(T('plan.btn.resume')) + '</button>'
            : '');
      const isCompleted = plan.status === 'completed';
      const planThreadId = plan.threadId || (plan.participatingMentorIds && plan.participatingMentorIds[0]) || 'barrett';
      const completedSummaryHtml = isCompleted
        ? '<div class="plan-complete-summary" role="status">' +
            '<div class="plan-complete-heading">' + I('check', { size: 15 }) + '<b>' + E(T('plan.completed.heading')) + '</b></div>' +
            '<p>' + E(T('plan.completed.summary', { tasks: stats.completedTasks, totalTasks: stats.totalTasks, days: stats.completedDays, totalDays: stats.totalDays })) + '</p>' +
          '</div>'
        : '';
      const progressActionsHtml = isCompleted
        ? '<a class="btn ghost sm" href="#/chat/' + E(planThreadId) + '">' + E(T('plan.btn.discussMentors')) + '</a>' +
          '<button type="button" class="btn sm" data-act="plan-next-cycle" data-thread-id="' + E(planThreadId) + '">' + E(T('plan.btn.nextCycle')) + '</button>'
        : '<a class="btn ghost sm" href="#/chat/' + E(planThreadId) + '">' + E(T('plan.btn.discussMentors')) + '</a>' +
          '<button type="button" class="btn ghost sm" data-act="plan-modify-active" data-plan-id="' + E(plan.id) + '" data-thread-id="' + E(plan.threadId || 'barrett') + '">' + E(T('plan.btn.modifyPlan')) + '</button>' +
          pauseResumeBtn +
          '<button type="button" class="btn ghost sm danger-txt" data-act="plan-cancel-active" data-plan-id="' + E(plan.id) + '">' + E(T('plan.btn.endPlan')) + '</button>';

      return '<section class="plan-prog-section" id="plan-prog-section">' +
        '<div class="sec"><h3>' + E(T('plan.progress.sectionTitle')) + '</h3>' + statusBadgeHtml(plan.status) + '</div>' +
        '<div class="card plan-overview-card">' +
          '<div class="plan-ov-top">' +
            '<div>' +
              '<h2 class="plan-ov-title">' + E(plan.title) + '</h2>' +
              '<div class="plan-ov-dates">' + E(formatDateShort(stats.startDate)) + ' → ' + E(formatDateShort(stats.endDate)) + ' · v' + E(String(plan.version || 1)) + '</div>' +
            '</div>' +
            '<div class="plan-ov-pct">' + E(stats.overallPct + '%') + '</div>' +
          '</div>' +
          '<div class="plan-overall-bar"><i style="width:' + stats.overallPct + '%"></i></div>' +
          completedSummaryHtml +
          '<div class="plan-ov-mentors">' + mentorChipsHtml(plan.participatingMentorIds) + '</div>' +
          '<div class="plan-ov-kpis">' +
            '<div><b>' + E(isCompleted ? (padDay(stats.totalDays) + ' / ' + padDay(stats.totalDays)) : T('plan.dayBadge', { cur: padDay(stats.currentDayNumber), total: 30 })) + '</b><span>' + E(T(isCompleted ? 'plan.completed.duration' : 'plan.progress.currentDay')) + '</span></div>' +
            '<div><b>' + E(String(stats.completedDays)) + '</b><span>' + E(T('plan.progress.completedDays')) + '</span></div>' +
            '<div><b>' + E(String(stats.remainingDays)) + '</b><span>' + E(T('plan.progress.remainingDays')) + '</span></div>' +
          '</div>' +
          '<div class="plan-ov-acts">' +
            progressActionsHtml +
          '</div>' +
          histHtml +
        '</div>' +
        '<div class="card plan-cal-card">' +
          '<div class="plan-cal-legend">' +
            '<span><i class="dot done"></i>' + E(T('plan.cal.completed')) + '</span>' +
            '<span><i class="dot cur"></i>' + E(T('plan.cal.current')) + '</span>' +
            '<span><i class="dot rec"></i>' + E(T('plan.cal.recovery')) + '</span>' +
            '<span><i class="dot up"></i>' + E(T('plan.cal.upcoming')) + '</span>' +
            '<span><i class="dot missed"></i>' + E(T('plan.cal.incomplete')) + '</span>' +
          '</div>' +
          '<div class="plan-cal-grid">' + calendarTiles + '</div>' +
        '</div>' +
        (selDay
          ? '<div class="card plan-day-detail-card">' +
              '<div class="plan-day-nav">' +
                '<button type="button" class="iconbtn" data-act="plan-select-day" data-plan-id="' + E(plan.id) + '" data-day="' + E(String(Math.max(1, selDay.dayNumber - 1))) + '"' + (selDay.dayNumber <= 1 ? ' disabled' : '') + '>' + I('back') + '</button>' +
                '<div class="grow">' +
                  '<div class="plan-day-det-k">' + E(T('plan.dayBadge', { cur: padDay(selDay.dayNumber), total: 30 })) + ' · ' + E(formatDateShort(selDay.date)) + '</div>' +
                  '<div class="plan-day-det-t">' + E(selDay.title) + '</div>' +
                '</div>' +
                '<button type="button" class="iconbtn" data-act="plan-select-day" data-plan-id="' + E(plan.id) + '" data-day="' + E(String(Math.min(30, selDay.dayNumber + 1))) + '"' + (selDay.dayNumber >= 30 ? ' disabled' : '') + '>' + I('chevron') + '</button>' +
              '</div>' +
              (selDay.description ? '<p class="plan-day-det-desc">' + E(selDay.description) + '</p>' : '') +
              (isFuture ? '<div class="plan-future-note">' + I('lock', { size: 13 }) + ' <span>' + E(T('plan.task.futureReadonly')) + '</span></div>' : '') +
              selDetailBody +
            '</div>'
          : '') +
      '</section>';
    }
  };
})();
