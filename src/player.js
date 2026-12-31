// Player do PoorFlix: streaming, qualidades, legendas, IA em tempo real,
// timer de sono, comparação antes/depois, mini player e atalhos de teclado.

import { t, getLanguage, languageName } from './i18n.js';
import { icon, esc, toast, openModal, closeModal } from './ui.js';
import { formatTime, formatSize, clamp, copyToClipboard } from './utils.js';
import {
  getSettings, updateSettings, getProgress, setProgress, recordHistory,
  addWatchTime, makeStub, removeProgress,
} from './store.js';
import { getItem, curatedStub, getCachedItem } from './api.js';
import { CURATED_BY_ID } from './data.js';
import { VisionUpscaler } from './upscaler.js';
import { getRecommendations } from './recommend.js';
import { posterHTML } from './poster.js';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SUBTITLE_SIZES = ['sm', 'md', 'lg'];

function heightLabel(height) {
  if (!height) return '';
  if (height >= 2160) return '4K';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  return `${height}p`;
}

function fileNameFromPath(filePath) {
  return String(filePath || '').split('/').pop() || 'poorflix';
}

export class PlayerController {
  constructor(root) {
    this.root = root;
    this.mode = 'closed';
    this.item = null;
    this.stub = null;
    this.variant = null;
    this.variantIndex = -1;
    this.duration = 0;
    this.actualWidth = 0;
    this.actualHeight = 0;
    this.nativeHeight = 0;
    this.playing = false;
    this.ended = false;
    this.error = false;
    this.scrubbing = false;
    this.pendingSeek = null;
    this.pendingAutoplay = false;
    this.pendingWatch = 0;
    this.lastSaved = 0;
    this.lastCaption = '';
    this.userAiChoice = null;
    this.aiAvailable = VisionUpscaler.isSupported();
    this.aiOn = false;
    this.aiError = false;
    this.aiStrength = 'balanced';
    this.upscaler = null;
    this.activeSubtitle = null;
    this.cues = [];
    this.subOffset = 0;
    this.subSize = getSettings().subSize || 'md';
    this.popoverType = null;
    this.nextUp = null;
    this.sleepChoice = 'off';
    this.sleepTimeout = null;
    this.sleepMode = 'off';
    this.openToken = 0;
    this.compareDialog = null;
    this._subtitleAbort = null;
    this._vfcId = null;
    this._rafId = null;
    this._frameLoopRunning = false;
    this._uiLoopRunning = false;
    this._uiRaf = null;
    this._switching = false;
    this._returnFocus = null;
    this._ignorePauseOnce = false;
    this._toastGuard = {};

    this.root.classList.add('player');
    this._renderShell();
    this._bindVideo();
    this._bindUi();
    this._refreshLabels();
    this._applySubtitleSize();

    this._watchTimer = window.setInterval(() => {
      if (this.mode === 'closed' || !this.video || this.video.paused || this.video.ended) return;
      this.pendingWatch += 1;
      if (this.pendingWatch >= 10) this._flushWatch();
    }, 1000);
  }

  /* ---------------------------------------------------------------- */
  /* Estrutura da interface                                            */
  /* ---------------------------------------------------------------- */

  _renderShell() {
    this.root.innerHTML = `
      <div class="player__stage" data-stage tabindex="-1">
        <video class="player__video" data-video playsinline webkit-playsinline crossorigin="anonymous" preload="metadata"></video>
        <canvas class="player__canvas" data-canvas hidden aria-hidden="true"></canvas>

        <div class="player__shade player__shade--top" aria-hidden="true"></div>
        <div class="player__shade player__shade--bottom" aria-hidden="true"></div>

        <div class="player__top" data-top>
          <button class="p-round" type="button" data-action="exit" data-i18n-aria="closePlayer" data-autofocus>${icon('arrowLeft', { size: 22 })}</button>
          <div class="player__heading">
            <strong class="player__title" data-title></strong>
            <span class="player__meta" data-meta></span>
          </div>
          <div class="player__badges">
            <span class="p-badge" data-quality-badge hidden></span>
            <span class="p-badge p-badge--ai" data-ai-badge hidden></span>
          </div>
        </div>

        <div class="player__center" data-center aria-hidden="true">
          <span class="player__center-btn" data-center-icon>${icon('play', { size: 38 })}</span>
        </div>

        <div class="player__seek-feedback" data-seek-feedback aria-hidden="true"></div>

        <div class="player__loading" data-loading hidden>
          <span class="p-spinner" aria-hidden="true"></span>
          <span data-loading-text></span>
        </div>

        <div class="player__captions captions--${this.subSize}" data-captions hidden aria-live="off"></div>

        <div class="player__error" data-error hidden></div>
        <div class="player__ended" data-ended hidden></div>

        <div class="player__controls" data-controls>
          <div class="p-progress" data-progress role="slider" tabindex="0" aria-label="Progresso" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" data-i18n-aria="videoArea">
            <div class="p-progress__track">
              <div class="p-progress__buffered" data-buffered></div>
              <div class="p-progress__played" data-played></div>
            </div>
            <div class="p-progress__preview" data-preview hidden></div>
          </div>
          <div class="p-controls__row">
            <button class="p-btn p-toggle-btn" type="button" data-action="toggle" data-i18n-aria="play">${icon('play', { size: 22 })}</button>
            <button class="p-btn" type="button" data-action="back10" data-i18n-aria="skipBack">${icon('skipBack', { size: 21 })}</button>
            <button class="p-btn" type="button" data-action="fwd10" data-i18n-aria="skipForward">${icon('skipForward', { size: 21 })}</button>
            <button class="p-btn p-volume-btn" type="button" data-action="mute" data-i18n-aria="mute" data-mute-btn>${icon('volume', { size: 21 })}</button>
            <div class="p-volume"><input type="range" min="0" max="100" value="100" data-volume aria-label="Volume" data-i18n-aria="volume"></div>
            <span class="p-time" data-time>0:00 / 0:00</span>
            <span class="p-spacer"></span>
            <button class="p-ai-chip" type="button" data-action="ai" data-ai-chip>
              ${icon('sparkles', { size: 16 })}<span class="p-ai-chip__label" data-ai-chip-label></span>
            </button>
            <button class="p-btn" type="button" data-action="captions" data-i18n-aria="captions">${icon('captions', { size: 21 })}</button>
            <button class="p-btn p-quality-btn" type="button" data-action="quality" data-quality-btn aria-label="Qualidade" data-i18n-aria="quality"><span data-quality-btn-label></span></button>
            <button class="p-btn p-pip-btn" type="button" data-action="pip" data-i18n-aria="pip">${icon('pip', { size: 21 })}</button>
            <button class="p-btn p-mini-btn" type="button" data-action="minimize" data-i18n-aria="miniPlayer">${icon('minimize', { size: 20 })}</button>
            <button class="p-btn" type="button" data-action="more" data-i18n-aria="moreOptions">${icon('more', { size: 21 })}</button>
            <button class="p-btn" type="button" data-action="fullscreen" data-i18n-aria="fullscreen" data-fullscreen-btn>${icon('maximize', { size: 21 })}</button>
          </div>
        </div>

        <div class="player__popover" data-popover hidden role="menu"></div>

        <div class="player__mini-bar" data-mini-bar>
          <button class="p-mini-btn-round" type="button" data-action="expand" data-i18n-aria="expandPlayer">${icon('maximize', { size: 17 })}</button>
          <span class="p-mini-title" data-mini-title></span>
          <button class="p-mini-btn-round p-toggle-btn" type="button" data-action="toggle" data-i18n-aria="play">${icon('play', { size: 17 })}</button>
          <button class="p-mini-btn-round" type="button" data-action="close" data-i18n-aria="closePlayer">${icon('x', { size: 17 })}</button>
        </div>
      </div>`;

    const q = (selector) => this.root.querySelector(selector);
    this.stageEl = q('[data-stage]');
    this.video = q('[data-video]');
    this.canvasEl = q('[data-canvas]');
    this.topEl = q('[data-top]');
    this.titleEl = q('[data-title]');
    this.metaEl = q('[data-meta]');
    this.qualityBadgeEl = q('[data-quality-badge]');
    this.aiBadgeEl = q('[data-ai-badge]');
    this.centerEl = q('[data-center]');
    this.centerIconEl = q('[data-center-icon]');
    this.seekFeedbackEl = q('[data-seek-feedback]');
    this.loadingEl = q('[data-loading]');
    this.loadingTextEl = q('[data-loading-text]');
    this.captionsEl = q('[data-captions]');
    this.errorEl = q('[data-error]');
    this.endedEl = q('[data-ended]');
    this.controlsEl = q('[data-controls]');
    this.progressEl = q('[data-progress]');
    this.bufferedEl = q('[data-buffered]');
    this.playedEl = q('[data-played]');
    this.previewEl = q('[data-preview]');
    this.timeEl = q('[data-time]');
    this.muteBtn = q('[data-mute-btn]');
    this.volumeInput = q('[data-volume]');
    this.aiChip = q('[data-ai-chip]');
    this.aiChipLabel = q('[data-ai-chip-label]');
    this.qualityBtn = q('[data-quality-btn]');
    this.qualityBtnLabel = q('[data-quality-btn-label]');
    this.fullscreenBtn = q('[data-fullscreen-btn]');
    this.popoverEl = q('[data-popover]');
    this.miniTitleEl = q('[data-mini-title]');
  }

  _bindVideo() {
    const video = this.video;

    video.addEventListener('loadedmetadata', () => {
      if (!video.getAttribute('src')) return;
      this.pendingAutoplayCopy = this.pendingAutoplay;
      this._switching = false;
      this.duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : (this.variant?.lengthSeconds || 0);
      this.actualWidth = video.videoWidth || this.variant?.width || 0;
      this.actualHeight = video.videoHeight || this.variant?.height || 0;
      this.nativeHeight = this.actualHeight;
      if (this.pendingSeek != null) {
        const targetTime = clamp(this.pendingSeek, 0, Math.max(0, this.duration - 1));
        if (targetTime > 1) {
          try { video.currentTime = targetTime; } catch { /* ignora */ }
          if (this.pendingAutoplayCopy) toast(t('resumeFrom', { time: formatTime(targetTime, { forceHours: this.duration >= 3600 }) }), { duration: 2400 });
        }
        this.pendingSeek = null;
      }
      this._evaluateAI();
      this._updateMetaBadges();
      this._updatePlaybackUI();
      this._renderOnce();
    });

    video.addEventListener('loadeddata', () => {
      if (this.aiOn) this._renderOnce();
    });

    video.addEventListener('canplay', () => {
      if (!video.getAttribute('src')) return;
      this._renderOnce();
      if (!this.error && !this.ended) this._hideLoading();
      if (this.pendingAutoplay) {
        this.pendingAutoplay = false;
        this._attemptPlay(true);
      }
    });

    video.addEventListener('play', () => {
      if (!video.getAttribute('src')) return;
      this.playing = true;
      this.ended = false;
      this._updateRootState();
      this._updatePlayIcons();
      this._startUiLoop();
      if (this.aiOn) { this._renderOnce(); this._startFrameLoop(); }
      this._showControls();
    });

    video.addEventListener('playing', () => {
      this.playing = true;
      this._hideLoading();
      this.root.classList.remove('is-buffering');
      this._updateRootState();
      this._updatePlayIcons();
      this._showControls();
    });

    video.addEventListener('pause', () => {
      if (!video.getAttribute('src')) return;
      this.playing = false;
      if (this._switching) return;
      if (video.ended) {
        this._updateRootState();
        this._updatePlayIcons();
        return;
      }
      this._stopUiLoop();
      this._stopFrameLoop();
      this._flushWatch();
      this._saveProgress();
      this._updateRootState();
      this._updatePlayIcons();
      this._updatePlaybackUI();
      this._showControls(true);
      this._renderOnce();
    });

    video.addEventListener('waiting', () => {
      if (!video.getAttribute('src') || this.ended || this.error) return;
      this.root.classList.add('is-buffering');
      this._showLoading(t('buffering'));
    });

    video.addEventListener('seeking', () => {
      if (!video.getAttribute('src')) return;
      if (video.readyState < 3 && !this.pendingAutoplay) this.root.classList.add('is-buffering');
    });

    video.addEventListener('seeked', () => {
      if (!video.getAttribute('src')) return;
      this.root.classList.remove('is-buffering');
      if (video.readyState >= 2) this._hideLoading();
      this._updatePlaybackUI();
      if (this.aiOn) this._renderOnce();
      this._saveProgress();
    });

    video.addEventListener('timeupdate', () => {
      if (!this._uiLoopRunning) this._updatePlaybackUI();
      const now = Date.now();
      if (this.playing && now - this.lastSaved > 5000) this._saveProgress();
    });

    video.addEventListener('progress', () => this._updateBuffered());
    video.addEventListener('durationchange', () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        this.duration = video.duration;
        this._updatePlaybackUI();
      }
    });
    video.addEventListener('volumechange', () => this._updateVolumeUI());
    video.addEventListener('ratechange', () => this._updateSpeedLabel());

    video.addEventListener('ended', () => {
      if (!video.getAttribute('src')) return;
      this._handleEnded();
    });

    video.addEventListener('error', () => {
      if (!video.getAttribute('src')) return;
      const code = video.error?.code || 0;
      this._switching = false;
      this._handlePlaybackError(code);
    });

    video.addEventListener('enterpictureinpicture', () => this._updatePipButton(true));
    video.addEventListener('leavepictureinpicture', () => this._updatePipButton(false));
  }

  _bindUi() {
    this.root.addEventListener('click', (event) => {
      const downloadLink = event.target.closest('[data-download]');
      if (downloadLink) {
        this._closePopover();
        toast(t('downloadStarted'), { duration: 2400 });
        return;
      }
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;
      event.preventDefault();
      event.stopPropagation();
      this._handleAction(actionEl.dataset.action, actionEl, event);
    });

    this.stageEl.addEventListener('click', (event) => this._handleStageClick(event));
    this.stageEl.addEventListener('pointermove', (event) => {
      if (this.mode === 'full' && this.playing && event.pointerType !== 'touch') this._showControls();
    });
    this.stageEl.addEventListener('dblclick', (event) => {
      if (this.mode !== 'full') return;
      if (event.target.closest('button, a, input, [data-progress], [data-popover], [data-controls], [data-top], [data-error], [data-ended]')) return;
      this.toggleFullscreen();
    });

    this.volumeInput.addEventListener('input', () => this._setVolume(Number(this.volumeInput.value) / 100));

    // Barra de progresso: arrastar, clicar e teclado.
    const bar = this.progressEl;
    const ratioFromEvent = (event) => {
      const rect = bar.getBoundingClientRect();
      return clamp((event.clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
    };
    const showPreview = (ratio) => {
      if (!this.duration) return;
      const pct = `${(ratio * 100).toFixed(2)}%`;
      this.previewEl.hidden = false;
      this.previewEl.style.left = pct;
      this.previewEl.textContent = formatTime(ratio * this.duration, { forceHours: this.duration >= 3600 });
    };
    bar.addEventListener('pointerdown', (event) => {
      if (!this.duration || this.error || !this.variant) return;
      bar.setPointerCapture(event.pointerId);
      this.scrubbing = true;
      this._showControls(true);
      const ratio = ratioFromEvent(event);
      showPreview(ratio);
      this._seekTo(ratio * this.duration);
    });
    bar.addEventListener('pointermove', (event) => {
      const ratio = ratioFromEvent(event);
      showPreview(ratio);
      if (this.scrubbing) this._seekTo(ratio * this.duration);
    });
    const finishScrub = (event) => {
      if (!this.scrubbing) return;
      this.scrubbing = false;
      try { bar.releasePointerCapture(event.pointerId); } catch { /* ignora */ }
      this.previewEl.hidden = true;
      this._saveProgress();
      this._showControls();
    };
    bar.addEventListener('pointerup', finishScrub);
    bar.addEventListener('pointercancel', finishScrub);
    bar.addEventListener('pointerleave', () => { if (!this.scrubbing) this.previewEl.hidden = true; });
    bar.addEventListener('keydown', (event) => {
      if (!this.duration) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); event.stopPropagation(); this._seekTo(this.video.currentTime - 5); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); this._seekTo(this.video.currentTime + 5); }
      else if (event.key === 'Home') { event.preventDefault(); event.stopPropagation(); this._seekTo(0); }
      else if (event.key === 'End') { event.preventDefault(); event.stopPropagation(); this._seekTo(this.duration - 1); }
    });

    document.addEventListener('keydown', (event) => this._onKeydown(event));
    document.addEventListener('fullscreenchange', () => this._updateFullscreenButton());
    document.addEventListener('webkitfullscreenchange', () => this._updateFullscreenButton());
  }

  /* ---------------------------------------------------------------- */
  /* Abrir / fechar / modos                                            */
  /* ---------------------------------------------------------------- */

  async open(itemOrId, { autoplay = true } = {}) {
    const incoming = typeof itemOrId === 'string' ? { id: itemOrId } : { ...(itemOrId || {}) };
    const id = incoming.id || itemOrId;
    if (!id) return;
    if (this.mode !== 'closed' && this.item?.id === id) {
      this.expand();
      return;
    }
    if (this.mode === 'closed') this._returnFocus = document.activeElement;
    if (this.mode !== 'closed') this._teardownPlayback(true);

    const token = ++this.openToken;
    const fallback = (incoming.fetchedAt && Array.isArray(incoming.videos)) ? incoming : (curatedStub(id) || incoming);
    this._resetStateForOpen(id, fallback);
    const hasDetails = !!(incoming.fetchedAt && Array.isArray(incoming.videos));
    this._setMode('full');
    this._refreshLabels();
    requestAnimationFrame(() => {
      if (this.mode !== 'full') return;
      const back = this.root.querySelector('[data-action="exit"]');
      if (back) {
        try { back.focus({ preventScroll: true }); } catch { /* ignora */ }
      }
    });
    if (!hasDetails) this._showLoading(t('loadingStream'));

    try {
      const full = hasDetails ? incoming : await getItem(id);
      if (token !== this.openToken) return;
      this.item = full;
      this.stub = makeStub(full);
      this._updateHeader();
      this.root.setAttribute('aria-label', full.title || t('videoArea'));
      recordHistory(this.stub);
      if (!full.videos || !full.videos.length) {
        this._showNoSources(full);
        return;
      }
      const index = this._chooseDefaultVariant(full);
      this._loadVariant(index, { autoplay, resume: true });
    } catch (error) {
      if (token !== this.openToken) return;
      this.item = curatedStub(id) || fallback;
      this.stub = makeStub(this.item);
      this._updateHeader();
      this._showError(error?.offline ? t('errorNetwork') : (error?.message || t('errorNetwork')), { canRetry: true, canNext: false });
    }
  }

  _resetStateForOpen(id, item) {
    this.item = item || { id };
    this.stub = makeStub(this.item);
    this.variant = null;
    this.variantIndex = -1;
    this.duration = 0;
    this.actualWidth = 0;
    this.actualHeight = 0;
    this.nativeHeight = 0;
    this.playing = false;
    this.ended = false;
    this.error = false;
    this.scrubbing = false;
    this.pendingSeek = null;
    this.pendingAutoplay = false;
    this.pendingAutoplayCopy = false;
    this.userAiChoice = null;
    this.aiOn = false;
    this.aiError = false;
    this.nextUp = null;
    this.lastCaption = '';
    this.captionsEl.hidden = true;
    this.captionsEl.textContent = '';
    this.captionsEl.classList.remove('is-visible');
    this.activeSubtitle = null;
    this.cues = [];
    this.subOffset = 0;
    this._subtitleAbort?.abort();
    this._subtitleAbort = null;
    this._clearSleep();
    this.sleepChoice = 'off';
    this._closePopover();
    this._closeCompare();
    this.errorEl.hidden = true;
    this.errorEl.innerHTML = '';
    this.endedEl.hidden = true;
    this.endedEl.innerHTML = '';
    this.loadingEl.hidden = true;
    this.previewEl.hidden = true;
    this.root.classList.remove('is-playing', 'is-idle', 'is-loading', 'is-buffering', 'has-error', 'has-ended');
    this._stopFrameLoop();
    this._stopUiLoop();
    this._disableAI();
    this.video.pause();
    this.video.removeAttribute('src');
    try { this.video.load(); } catch { /* ignora */ }
    this.video.playbackRate = 1;
    this.video.muted = false;
    this._updateHeader();
    this._updatePlayIcons();
    this._updatePlaybackUI();
    this._updateVolumeUI();
    this._updateSpeedLabel();
  }

  _teardownPlayback(save = true) {
    if (save) {
      this._saveProgress(true);
      this._flushWatch();
    }
    this._stopFrameLoop();
    this._stopUiLoop();
    this._clearSleep();
    this._closePopover();
    this._closeCompare();
    this._subtitleAbort?.abort();
    this._subtitleAbort = null;
    try { this.video.pause(); } catch { /* ignora */ }
    this.video.removeAttribute('src');
    try { this.video.load(); } catch { /* ignora */ }
    this.playing = false;
    this.ended = false;
    this.error = false;
    this.scrubbing = false;
    this.activeSubtitle = null;
    this.cues = [];
    this.captionsEl.hidden = true;
    this.captionsEl.textContent = '';
    this._disableAI();
    this.aiOn = false;
    this.item = null;
    this.stub = null;
    this.variant = null;
    this.variantIndex = -1;
    this.nextUp = null;
    this.root.classList.remove('is-playing', 'is-loading', 'is-buffering', 'is-idle', 'has-error', 'has-ended');
    this.loadingEl.hidden = true;
    this.errorEl.hidden = true;
    this.errorEl.innerHTML = '';
    this.endedEl.hidden = true;
    this.endedEl.innerHTML = '';
  }

  close() {
    if (this.mode === 'closed') return;
    this.openToken += 1;
    this._teardownPlayback(true);
    this._setMode('closed');
    const target = this._returnFocus;
    this._returnFocus = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch { /* ignora */ }
    }
  }

  _setMode(mode) {
    this.mode = mode;
    const root = this.root;
    document.body.classList.toggle('has-player', mode === 'full');
    document.body.classList.toggle('has-mini-player', mode === 'mini');
    if (mode === 'closed') {
      root.hidden = true;
      root.classList.remove('is-full', 'is-mini');
      root.removeAttribute('role');
      root.removeAttribute('aria-modal');
      root.removeAttribute('aria-label');
      document.body.classList.remove('has-player', 'has-mini-player');
      return;
    }
    root.hidden = false;
    root.classList.toggle('is-full', mode === 'full');
    root.classList.toggle('is-mini', mode === 'mini');
    if (mode === 'full') {
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', this.item?.title || t('videoArea'));
    } else {
      root.setAttribute('role', 'complementary');
      root.removeAttribute('aria-modal');
      root.setAttribute('aria-label', `${this.item?.title || ''} — ${t('miniPlayer')}`);
    }
  }

  minimize() {
    if (this.mode !== 'full') return;
    this._closePopover();
    this._setMode('mini');
    this._updateRootState();
    const btn = this.root.querySelector('[data-action="expand"]');
    if (btn) btn.focus({ preventScroll: true });
    this._updateMiniUi();
  }

  expand() {
    if (this.mode !== 'mini') return;
    this._setMode('full');
    this._updateRootState();
    this._refreshLabels();
    this._updatePlayIcons();
    this._updateMetaBadges();
    this._updatePlaybackUI();
    this._showControls(this.video.paused);
    const back = this.root.querySelector('[data-action="exit"]');
    if (back) back.focus({ preventScroll: true });
  }

  _updateMiniUi() {
    if (this.miniTitleEl) this.miniTitleEl.textContent = this.item?.title || '';
  }

  _handleStageClick(event) {
    if (event.target.closest('button, a, input, [data-progress], [data-popover], [data-controls], [data-top], [data-error], [data-ended], [data-mini-bar]')) return;
    if (this.mode === 'mini') {
      this.togglePlay();
      return;
    }
    if (this.error || this.ended) return;
    if (this.video.paused) {
      this._attemptPlay();
      return;
    }
    if (this.root.classList.contains('is-idle')) this._showControls();
    else this._hideControlsNow();
  }

  /* ---------------------------------------------------------------- */
  /* Reprodução e qualidade                                            */
  /* ---------------------------------------------------------------- */

  _chooseDefaultVariant(item) {
    const variants = item.videos || [];
    if (getSettings().reduceData) {
      const index = variants.findIndex((v) => v.height > 0 && v.height <= 720);
      if (index >= 0) return index;
    }
    return 0;
  }

  _loadVariant(index, { autoplay = true, resume = true } = {}) {
    const videos = this.item?.videos || [];
    const variant = videos[index];
    if (!variant) return;
    const video = this.video;
    const previousTime = this.variant ? video.currentTime || 0 : 0;
    let seekTarget = null;
    if (this.variant && previousTime > 1) seekTarget = previousTime;
    else if (resume !== false) {
      const saved = getProgress(this.item.id);
      if (saved && !saved.completed && saved.t > 5 && saved.d > 0 && saved.t < saved.d - 8) seekTarget = saved.t;
    }

    this._stopFrameLoop();
    this._stopUiLoop();
    this._disableAI();
    this._switching = true;
    this.variantIndex = index;
    this.variant = variant;
    this.duration = variant.lengthSeconds || 0;
    this.pendingSeek = seekTarget;
    this.pendingAutoplay = autoplay;
    this.pendingAutoplayCopy = false;
    this.playing = false;
    this.ended = false;
    this.error = false;
    this._updateRootState();
    this.endedEl.hidden = true;
    this.endedEl.innerHTML = '';
    this.errorEl.hidden = true;
    this.errorEl.innerHTML = '';
    this.root.classList.remove('has-error', 'has-ended', 'is-idle', 'is-buffering');
    this._updateHeader();
    this._updatePlayIcons();
    this._updatePlaybackUI();
    this._showLoading(t('connectingSource', { quality: variant.label || t('quality') }));

    video.pause();
    video.src = variant.url;
    video.load();
  }

  switchVariant(index) {
    if (index === this.variantIndex || !this.item?.videos?.[index]) return;
    const wasPlaying = !this.video.paused && !this.video.ended;
    this._loadVariant(index, { autoplay: wasPlaying, resume: true });
  }

  _attemptPlay(fromAuto = false) {
    if (!this.video.getAttribute('src')) return;
    this.pendingAutoplay = false;
    let promise;
    try { promise = this.video.play(); } catch { promise = null; }
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        this.playing = false;
        this._updateRootState();
        this._updatePlayIcons();
        if (this.mode === 'full') this._showControls(true);
        if (fromAuto) toast(t('autoplayBlocked'), { duration: 2800 });
      });
    }
  }

  togglePlay() {
    if (this.error || this.ended || !this.variant) return;
    if (!this.video.getAttribute('src')) return;
    if (this.video.paused) this._attemptPlay();
    else this.video.pause();
  }

  _seekTo(seconds) {
    if (!this.duration || !Number.isFinite(this.duration)) return;
    const target = clamp(seconds, 0, Math.max(0, this.duration - 0.25));
    try { this.video.currentTime = target; } catch { /* ignora */ }
  }

  seekBy(delta) {
    if (!this.variant || this.ended) return;
    this._seekTo((this.video.currentTime || 0) + delta);
    this._showControls();
    const label = delta > 0 ? `+${delta}s` : `${delta}s`;
    this.seekFeedbackEl.textContent = label;
    this.seekFeedbackEl.classList.add('is-visible');
    clearTimeout(this._seekFeedbackTimer);
    this._seekFeedbackTimer = setTimeout(() => this.seekFeedbackEl.classList.remove('is-visible'), 650);
  }

  _setVolume(value) {
    const volume = clamp(Number(value) || 0, 0, 1);
    this.video.volume = volume;
    if (volume > 0) this.video.muted = false;
    this._updateVolumeUI();
  }

  toggleMute() {
    this.video.muted = !this.video.muted;
    if (!this.video.muted && this.video.volume === 0) this.video.volume = 0.6;
    this._updateVolumeUI();
  }

  async toggleFullscreen() {
    const element = this.root;
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        return;
      }
    } catch { /* segue para as alternativas */ }
    try {
      if (element.requestFullscreen) {
        await element.requestFullscreen();
        return;
      }
    } catch { /* WebView/Safari podem recusar; tenta o vídeo nativo */ }
    try {
      if (element.webkitRequestFullscreen) { element.webkitRequestFullscreen(); return; }
      if (this.video.webkitEnterFullscreen) { this.video.webkitEnterFullscreen(); }
    } catch { /* ignora */ }
  }

  async togglePip() {
    const video = this.video;
    if (!document.pictureInPictureEnabled || !video.requestPictureInPicture || video.disablePictureInPicture) {
      toast(t('pipUnsupported'));
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      toast(t('pipUnsupported'));
    }
  }

  _handlePlaybackError(code = 0) {
    this._hideLoading();
    this._stopFrameLoop();
    this._stopUiLoop();
    this.playing = false;
    this._updateRootState();
    const message = t('errorPlayback');
    const detail = code ? t('playbackErrorCode', { code }) : '';
    this._showError(message, { canRetry: true, canNext: (this.item?.videos?.length || 0) > 1, hint: t('errorPlaybackHint'), detail });
  }

  /* ---------------------------------------------------------------- */
  /* PoorFlix Vision (IA)                                              */
  /* ---------------------------------------------------------------- */

  _evaluateAI() {
    const settings = getSettings();
    const sourceHeight = this.nativeHeight || 0;
    const canUpscale = this.aiAvailable && sourceHeight > 0 && sourceHeight < 1080;
    this.canUpscale = canUpscale;
    const wantAI = canUpscale && (this.userAiChoice == null ? settings.autoAI !== false : this.userAiChoice === true);
    if (wantAI) this._enableAI();
    else this._disableAI();
    this._updateMetaBadges();
  }

  _enableAI() {
    if (!this.actualWidth || !this.actualHeight) { this.aiOn = false; return; }
    try {
      if (!this.upscaler) {
        this.upscaler = new VisionUpscaler(this.canvasEl, this.video, {
          onContextLost: () => this._handleAiLost(),
        });
      }
      this.upscaler.configure(this.actualWidth, this.actualHeight, this.aiStrength);
      this.aiOn = true;
      this.aiError = false;
      this.canvasEl.hidden = false;
      this.stageEl.classList.add('is-ai');
      this.video.classList.add('is-ai-source');
    } catch {
      this.aiOn = false;
      this.aiError = true;
      this.canvasEl.hidden = true;
      this.stageEl.classList.remove('is-ai');
      this.video.classList.remove('is-ai-source');
    }
    this._updateMetaBadges();
  }

  _disableAI() {
    this.aiOn = false;
    this._stopFrameLoop();
    if (this.canvasEl) this.canvasEl.hidden = true;
    if (this.stageEl) this.stageEl.classList.remove('is-ai');
    if (this.video) this.video.classList.remove('is-ai-source');
    this._updateMetaBadges();
  }

  _handleAiLost() {
    this.aiOn = false;
    this.aiError = true;
    this._stopFrameLoop();
    this.canvasEl.hidden = true;
    this.stageEl.classList.remove('is-ai');
    this.video.classList.remove('is-ai-source');
    this._updateMetaBadges();
    toast(t('aiUnavailable'));
  }

  toggleAI(force = null) {
    if (!this.canUpscale) return;
    const next = force == null ? !this.aiOn : !!force;
    this.userAiChoice = next;
    if (next) {
      this._enableAI();
      this._renderOnce();
      if (this.playing && !this.video.paused) this._startFrameLoop();
    } else {
      this._disableAI();
    }
  }

  setAiStrength(name) {
    if (!['subtle', 'balanced', 'strong'].includes(name)) return;
    this.aiStrength = name;
    if (this.upscaler && this.nativeHeight > 0) {
      try {
        this.upscaler.configure(this.actualWidth, this.actualHeight, name);
        this._renderOnce();
      } catch { /* ignora */ }
    }
  }

  _renderOnce() {
    if (!this.aiOn || !this.upscaler) return;
    try { this.upscaler.render(performance.now() / 1000); } catch { /* ignora */ }
  }

  _startFrameLoop() {
    if (!this.aiOn || this._frameLoopRunning || this.mode === 'closed') return;
    const video = this.video;
    this._frameLoopRunning = true;
    const tick = (now) => {
      if (!this._frameLoopRunning) return;
      if (!this.aiOn || !this.upscaler) { this._frameLoopRunning = false; return; }
      try { this.upscaler.render(now / 1000); } catch { /* ignora */ }
      if (video.paused || video.ended || this.mode === 'closed') {
        this._frameLoopRunning = false;
        this._vfcId = null;
        this._rafId = null;
        return;
      }
      if (typeof video.requestVideoFrameCallback === 'function') {
        this._vfcId = video.requestVideoFrameCallback((ts) => tick(ts));
      } else {
        this._rafId = requestAnimationFrame(tick);
      }
    };
    if (typeof video.requestVideoFrameCallback === 'function') {
      this._vfcId = video.requestVideoFrameCallback((ts) => tick(ts));
    } else {
      this._rafId = requestAnimationFrame(tick);
    }
  }

  _stopFrameLoop() {
    this._frameLoopRunning = false;
    if (this._vfcId != null && this.video && typeof this.video.cancelVideoFrameCallback === 'function') {
      try { this.video.cancelVideoFrameCallback(this._vfcId); } catch { /* ignora */ }
    }
    if (this._rafId != null) cancelAnimationFrame(this._rafId);
    this._vfcId = null;
    this._rafId = null;
  }

  async openCompare() {
    if (!this.aiOn || !this.upscaler || !this.video.videoWidth) {
      toast(t('compareUnavailable'));
      return;
    }
    this._closePopover();
    if (!this.video.paused) this.video.pause();
    this._stopFrameLoop();
    this.upscaler.render(performance.now() / 1000);
    const enhanced = this.upscaler.capture('image/jpeg', 0.93);
    const target = this.upscaler.target;
    const temp = document.createElement('canvas');
    temp.width = target.width;
    temp.height = target.height;
    const ctx = temp.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.video, 0, 0, temp.width, temp.height);
    const original = temp.toDataURL('image/jpeg', 0.93);
    if (!enhanced || !original) {
      toast(t('compareUnavailable'));
      return;
    }
    const aspect = this.video.videoWidth / this.video.videoHeight;
    const html = `
      <div class="compare">
        <div class="compare__frame" style="aspect-ratio:${aspect.toFixed(4)}">
          <img class="compare__img" src="${original}" alt="${esc(t('compareOriginal'))}" draggable="false">
          <img class="compare__img compare__img--enhanced" src="${enhanced}" alt="${esc(t('compareEnhanced'))}" draggable="false">
          <span class="compare__label compare__label--left">${esc(t('compareEnhanced'))}</span>
          <span class="compare__label compare__label--right">${esc(t('compareOriginal'))}</span>
          <span class="compare__divider" aria-hidden="true"></span>
        </div>
        <input class="compare__range" type="range" min="0" max="100" value="52" aria-label="${esc(t('compareHint'))}">
        <p class="compare__hint">${esc(t('compareHint'))}</p>
      </div>`;
    const dialog = openModal({ title: t('compareTitle'), html, className: 'modal--compare', closeLabel: t('compareClose') });
    if (!dialog) return;
    this.compareDialog = dialog;
    const range = dialog.content.querySelector('.compare__range');
    const enhancedImg = dialog.content.querySelector('.compare__img--enhanced');
    const divider = dialog.content.querySelector('.compare__divider');
    const update = () => {
      const value = clamp(Number(range.value) || 0, 0, 100);
      enhancedImg.style.clipPath = `inset(0 0 0 ${value}%)`;
      divider.style.left = `${value}%`;
    };
    range.addEventListener('input', update);
    update();
  }

  _closeCompare() {
    if (this.compareDialog) {
      const dialog = this.compareDialog;
      this.compareDialog = null;
      try { dialog.close(); } catch { /* ignora */ }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Legendas                                                          */
  /* ---------------------------------------------------------------- */

  async selectSubtitle(subtitle) {
    this._subtitleAbort?.abort();
    if (!subtitle) {
      this.activeSubtitle = null;
      this.cues = [];
      this.subOffset = 0;
      this.lastCaption = '';
      this.captionsEl.hidden = true;
      this.captionsEl.textContent = '';
      return;
    }
    this.activeSubtitle = subtitle;
    this.cues = [];
    this.lastCaption = '';
    const controller = new AbortController();
    this._subtitleAbort = controller;
    try {
      const response = await fetch(subtitle.url, { signal: controller.signal });
      if (!response.ok) throw new Error('caption');
      const text = await response.text();
      if (controller.signal.aborted) return;
      const cues = parseSubtitles(text, subtitle.format);
      if (!cues.length) throw new Error('empty');
      this.cues = cues;
      this._updateCaption(this.video.currentTime || 0);
      toast(t('captionsOn'), { duration: 1600 });
    } catch (error) {
      if (error?.name === 'AbortError') return;
      this.activeSubtitle = null;
      this.cues = [];
      toast(t('subtitlesLoadError'));
    }
  }

  _updateCaption(time) {
    let text = '';
    if (this.activeSubtitle && this.cues.length) {
      const adjusted = time - this.subOffset;
      const cue = findCue(this.cues, adjusted);
      if (cue) text = cue.text;
    }
    if (text !== this.lastCaption) {
      this.lastCaption = text;
      this.captionsEl.textContent = text;
      this.captionsEl.hidden = !text;
      this.captionsEl.classList.toggle('is-visible', !!text);
    }
  }

  _applySubtitleSize() {
    this.captionsEl.classList.remove('captions--sm', 'captions--md', 'captions--lg');
    this.captionsEl.classList.add(`captions--${this.subSize}`);
  }

  setSubtitleSize(size) {
    if (!SUBTITLE_SIZES.includes(size)) return;
    this.subSize = size;
    this._applySubtitleSize();
    updateSettings({ subSize: size });
  }

  adjustSubtitleOffset(delta) {
    this.subOffset = clamp(Math.round((this.subOffset + delta) * 10) / 10, -15, 15);
    this._updateCaption(this.video.currentTime || 0);
  }

  /* ---------------------------------------------------------------- */
  /* Timer de sono                                                     */
  /* ---------------------------------------------------------------- */

  _clearSleep() {
    if (this.sleepTimeout) clearTimeout(this.sleepTimeout);
    this.sleepTimeout = null;
    this.sleepMode = 'off';
  }

  setSleep(choice) {
    this._clearSleep();
    this.sleepChoice = choice;
    if (choice === 'off') return;
    if (choice === 'end') {
      this.sleepMode = 'end';
      toast(t('sleepSetEnd'), { duration: 2400 });
      return;
    }
    const minutes = Number(choice);
    if (!Number.isFinite(minutes) || minutes <= 0) { this.sleepChoice = 'off'; return; }
    this.sleepMode = 'timer';
    toast(t('sleepSet', { min: minutes }), { duration: 2400 });
    this.sleepTimeout = setTimeout(() => {
      this.sleepTimeout = null;
      this.sleepMode = 'off';
      this.sleepChoice = 'off';
      if (this.mode !== 'closed') {
        try { this.video.pause(); } catch { /* ignora */ }
        toast(t('sleepDone'), { duration: 3200 });
      }
    }, minutes * 60 * 1000);
  }

  /* ---------------------------------------------------------------- */
  /* Fim do filme                                                      */
  /* ---------------------------------------------------------------- */

  _handleEnded() {
    this.ended = true;
    this.playing = false;
    this._stopUiLoop();
    this._stopFrameLoop();
    this._hideLoading();
    this._flushWatch();
    const duration = Number.isFinite(this.video.duration) && this.video.duration > 0 ? this.video.duration : this.duration;
    if (this.item && this.stub && duration) {
      this.duration = duration;
      setProgress(this.stub, duration, duration, true);
      recordHistory(this.stub, { completed: true, t: duration, d: duration });
    }
    if (this.sleepMode === 'end') {
      this._clearSleep();
      this.sleepChoice = 'off';
    }
    this._updateRootState();
    this._updatePlayIcons();
    this._updatePlaybackUI();
    this.root.classList.add('has-ended');
    this.endedEl.hidden = false;
    this._renderEndScreen();
    this._showControls(true);
  }

  _renderEndScreen() {
    const title = this.item?.title || '';
    let next = null;
    try {
      next = getRecommendations({ forItem: this.item, limit: 1, exclude: [this.item?.id] })[0]?.item || null;
    } catch { next = null; }
    this.nextUp = next;
    const nextHTML = next ? `
      <div class="ended__next">
        <span class="ended__next-label">${esc(t('nextUp'))}</span>
        <button class="ended__next-card" type="button" data-action="play-next">
          ${posterHTML(next, { variant: 'mini' })}
          <span class="ended__next-info">
            <strong>${esc(next.title)}</strong>
            <span>${esc(next.year || '')}${next.curated ? ` · ${esc(t('curatedBadge'))}` : ''}</span>
            <span class="btn btn--small btn--primary">${icon('play', { size: 14 })}<span>${esc(t('watchNext'))}</span></span>
          </span>
        </button>
      </div>` : '';
    this.endedEl.innerHTML = `
      <div class="ended__inner">
        <span class="ended__icon">${icon('reel', { size: 34 })}</span>
        <h3 class="ended__title">${esc(t('endedTitle'))}</h3>
        <p class="ended__text">${esc(t('endedText', { title }))}</p>
        <div class="ended__actions">
          <button class="btn btn--primary" type="button" data-action="replay">${icon('replay', { size: 18 })}<span>${esc(t('replay'))}</span></button>
          <button class="btn btn--ghost-light" type="button" data-action="exit">${esc(t('closeEnd'))}</button>
        </div>
        ${nextHTML}
      </div>`;
    if (next) {
      const imgWrap = this.endedEl.querySelector('.ended__next-card .poster');
      if (imgWrap) imgWrap.classList.add('ended__poster');
    }
  }

  _replay() {
    if (!this.variant) return;
    this.ended = false;
    this.endedEl.hidden = true;
    this.endedEl.innerHTML = '';
    this.root.classList.remove('has-ended');
    if (this.stub) setProgress(this.stub, 0.1, this.duration || 1, false);
    try { this.video.currentTime = 0; } catch { /* ignora */ }
    this._updatePlayIcons();
    this._attemptPlay();
  }

  /* ---------------------------------------------------------------- */
  /* Ações da interface                                                */
  /* ---------------------------------------------------------------- */

  _handleAction(action, el, event) {
    switch (action) {
      case 'toggle': this.togglePlay(); break;
      case 'back10': this.seekBy(-10); break;
      case 'fwd10': this.seekBy(10); break;
      case 'mute': this.toggleMute(); break;
      case 'exit':
      case 'close': this.close(); break;
      case 'minimize': this.minimize(); break;
      case 'expand': this.expand(); break;
      case 'fullscreen': this.toggleFullscreen(); break;
      case 'pip': this.togglePip(); break;
      case 'ai': this._togglePopover('ai'); break;
      case 'quality': this._togglePopover('quality'); break;
      case 'captions': this._togglePopover('captions'); break;
      case 'more': this._togglePopover('more'); break;
      case 'popover-close': this._closePopover(); break;
      case 'quality-pick': {
        const index = Number(el.dataset.index);
        this._closePopover();
        this.switchVariant(index);
        break;
      }
      case 'speed-pick': {
        const speed = Number(el.dataset.speed);
        if (Number.isFinite(speed)) {
          this.video.playbackRate = speed;
          this._updateSpeedLabel();
          this._showControls();
        }
        this._closePopover();
        break;
      }
      case 'ai-toggle':
        this.toggleAI();
        this._rerenderPopover();
        break;
      case 'ai-strength':
        this.setAiStrength(el.dataset.strength);
        this._rerenderPopover();
        break;
      case 'compare':
        this.openCompare();
        break;
      case 'pick-sub': {
        const index = Number(el.dataset.index);
        const subtitle = index < 0 ? null : this.item?.subtitles?.[index];
        this._closePopover();
        this.selectSubtitle(subtitle || null);
        break;
      }
      case 'sub-size':
        this.setSubtitleSize(el.dataset.size);
        this._rerenderPopover();
        break;
      case 'sub-earlier':
        this.adjustSubtitleOffset(-0.5);
        this._rerenderPopover();
        break;
      case 'sub-later':
        this.adjustSubtitleOffset(0.5);
        this._rerenderPopover();
        break;
      case 'sleep':
        this.setSleep(el.dataset.sleep || 'off');
        this._rerenderPopover();
        break;
      case 'share': {
        const url = `${location.origin}${location.pathname}#/filme/${encodeURIComponent(this.item?.id || '')}`;
        copyToClipboard(url).then(() => toast(t('linkCopied')));
        this._closePopover();
        break;
      }
      case 'retry': {
        if (this.variant) this._loadVariant(this.variantIndex, { autoplay: true, resume: true });
        else if (this.item?.id) this.open(this.item.id);
        break;
      }
      case 'next-quality': {
        const count = this.item?.videos?.length || 0;
        if (count > 1) this._loadVariant((this.variantIndex + 1) % count, { autoplay: true, resume: true });
        break;
      }
      case 'replay': this._replay(); break;
      case 'play-next': {
        if (this.nextUp?.id) {
          const nextId = this.nextUp.id;
          this._teardownPlayback(true);
          this.open(nextId);
        }
        break;
      }
      case 'popover-noop': break;
      default: break;
    }
  }

  _onKeydown(event) {
    if (this.mode === 'closed') return;
    if (document.body.classList.contains('has-modal')) return;
    if (this.mode === 'mini' && !this.root.contains(event.target)) return;
    const target = event.target;
    const tag = target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const isButtonLike = target?.closest?.('button, a, [role="slider"]');
    if ((event.key === ' ' || event.key === 'Enter') && isButtonLike) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key;
    if (key === ' ' || key.toLowerCase() === 'k') {
      event.preventDefault();
      this.togglePlay();
    } else if (key === 'ArrowLeft') {
      event.preventDefault();
      this.seekBy(-10);
    } else if (key === 'ArrowRight') {
      event.preventDefault();
      this.seekBy(10);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      this._setVolume(this.video.volume + 0.05);
      this._showControls();
    } else if (key === 'ArrowDown') {
      event.preventDefault();
      this._setVolume(this.video.volume - 0.05);
      this._showControls();
    } else if (key.toLowerCase() === 'm') {
      this.toggleMute();
      this._showControls();
    } else if (key.toLowerCase() === 'f') {
      this.toggleFullscreen();
    } else if (key.toLowerCase() === 'c') {
      this._toggleCaptionsShortcut();
    } else if (key === 'Escape') {
      if (this.popoverType) {
        event.preventDefault();
        this._closePopover();
      } else if (this.mode === 'full' && !document.fullscreenElement) {
        event.preventDefault();
        this.close();
      }
    }
  }

  _toggleCaptionsShortcut() {
    if (!this.item?.subtitles?.length) {
      toast(t('captionsUnavailable'), { duration: 2200 });
      return;
    }
    if (this.activeSubtitle) {
      this.selectSubtitle(null);
    } else {
      this.selectSubtitle(this.item.subtitles[0]);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Popovers                                                          */
  /* ---------------------------------------------------------------- */

  _togglePopover(type) {
    if (this.popoverType === type) {
      this._closePopover();
      return;
    }
    this.openPopover(type);
  }

  openPopover(type) {
    this.popoverType = type;
    this.popoverEl.hidden = false;
    this.popoverEl.innerHTML = this._popoverHTML(type);
    this._showControls(true);
    requestAnimationFrame(() => {
      const first = this.popoverEl.querySelector('button:not([disabled]), a');
      if (first && this.mode === 'full') {
        try { first.focus({ preventScroll: true }); } catch { /* ignora */ }
      }
    });
  }

  _rerenderPopover() {
    if (!this.popoverType) return;
    this.popoverEl.innerHTML = this._popoverHTML(this.popoverType);
  }

  _closePopover() {
    if (!this.popoverType && this.popoverEl.hidden) return;
    this.popoverType = null;
    this.popoverEl.hidden = true;
    this.popoverEl.innerHTML = '';
    if (this.mode === 'full' && this.playing) this._showControls();
  }

  _popoverHead(title) {
    return `<div class="p-popover__head">
      <strong>${esc(title)}</strong>
      <button class="icon-btn p-popover__close" type="button" data-action="popover-close" aria-label="${esc(t('closeMenu'))}">${icon('x', { size: 18 })}</button>
    </div>`;
  }

  _popoverHTML(type) {
    const lang = getLanguage();
    if (type === 'quality') {
      const rows = (this.item?.videos || []).map((variant, index) => {
        const dims = variant.width && variant.height ? `${variant.width}×${variant.height}` : (variant.label || '—');
        const size = formatSize(variant.size, lang);
        const active = index === this.variantIndex;
        return `<button class="p-option ${active ? 'is-active' : ''}" type="button" data-action="quality-pick" data-index="${index}">
          <span class="p-option__main">
            <strong>${esc(variant.label || t('quality'))}</strong>
            <span>${esc(dims)}${size ? ` · ${esc(size)}` : ''}</span>
          </span>
          ${index === 0 ? `<span class="p-tag">${esc(t('bestSource'))}</span>` : ''}
          ${active ? icon('check', { size: 18 }) : ''}
        </button>`;
      }).join('');
      return `${this._popoverHead(t('quality'))}<div class="p-popover__body p-list">${rows || `<p class="p-note">${esc(t('noSources'))}</p>`}</div>`;
    }

    if (type === 'speed') {
      const current = this.video.playbackRate || 1;
      const rows = SPEEDS.map((speed) => {
        const active = Math.abs(current - speed) < 0.01;
        const label = speed === 1 ? t('speedNormal') : `${String(speed).replace('.', lang === 'pt' ? ',' : '.')}×`;
        return `<button class="p-option ${active ? 'is-active' : ''}" type="button" data-action="speed-pick" data-speed="${speed}">
          <span class="p-option__main"><strong>${esc(label)}</strong></span>${active ? icon('check', { size: 18 }) : ''}
        </button>`;
      }).join('');
      return `${this._popoverHead(t('speed'))}<div class="p-popover__body p-list">${rows}</div>`;
    }

    if (type === 'captions') {
      const subs = this.item?.subtitles || [];
      let list = `<p class="p-note">${esc(t('captionsUnavailable'))}</p>`;
      if (subs.length) {
        const activeIndex = this.activeSubtitle ? subs.indexOf(this.activeSubtitle) : -1;
        const rows = [
          `<button class="p-option ${activeIndex < 0 ? 'is-active' : ''}" type="button" data-action="pick-sub" data-index="-1">
            <span class="p-option__main"><strong>${esc(t('captionsOff'))}</strong></span>${activeIndex < 0 ? icon('check', { size: 18 }) : ''}
          </button>`,
          ...subs.map((sub, index) => {
            const active = index === activeIndex;
            const label = languageName(sub.lang, lang);
            const bits = [label];
            if (sub.auto) bits.push(t('subtitlesAuto'));
            if (sub.lang === 'und') bits.push(t('subtitlesUnd'));
            return `<button class="p-option ${active ? 'is-active' : ''}" type="button" data-action="pick-sub" data-index="${index}">
              <span class="p-option__main"><strong>${esc(bits[0])}</strong><span>${esc(bits.slice(1).join(' · '))}</span></span>${active ? icon('check', { size: 18 }) : ''}
            </button>`;
          }),
        ].join('');
        list = `<div class="p-list">${rows}</div>
          <div class="p-popover__section">
            <span class="p-popover__label">${esc(t('captionsSize'))}</span>
            <div class="p-segment">
              ${SUBTITLE_SIZES.map((size) => `<button type="button" class="p-segment__btn ${this.subSize === size ? 'is-active' : ''}" data-action="sub-size" data-size="${size}">${
                size === 'sm' ? t('sizeSmall') : size === 'md' ? t('sizeMedium') : t('sizeLarge')
              }</button>`).join('')}
            </div>
          </div>
          <div class="p-popover__section">
            <span class="p-popover__label">${esc(t('captionsDelay'))}</span>
            <div class="p-stepper">
              <button type="button" class="p-stepper__btn" data-action="sub-earlier" aria-label="${esc(t('captionsEarlier'))}">−${lang === 'pt' ? '0,5s' : '0.5s'}</button>
              <span class="p-stepper__value">${this.subOffset > 0 ? '+' : ''}${String(this.subOffset.toFixed(1)).replace('.', lang === 'pt' ? ',' : '.')}s</span>
              <button type="button" class="p-stepper__btn" data-action="sub-later" aria-label="${esc(t('captionsLater'))}">+${lang === 'pt' ? '0,5s' : '0.5s'}</button>
            </div>
          </div>`;
      }
      return `${this._popoverHead(t('captions'))}<div class="p-popover__body">${list}</div>`;
    }

    if (type === 'ai') {
      let body = '';
      if (!this.aiAvailable) {
        body = `<p class="p-note">${esc(t('aiUnavailable'))}</p>`;
      } else if (!this.nativeHeight) {
        body = `<p class="p-note">${esc(t('aiCalloutUnknown'))}</p>`;
      } else if (this.nativeHeight >= 1080) {
        body = `<p class="p-note p-note--strong">${esc(t('aiNative', { quality: heightLabel(this.nativeHeight) }))}</p>`;
      } else {
        const targetH = this.upscaler?.target?.height || 1080;
        const sourceLabel = heightLabel(this.nativeHeight) || this.variant?.label || '';
        const targetLabel = heightLabel(targetH);
        body = `
          <button class="switch ${this.aiOn ? 'is-on' : ''}" type="button" role="switch" aria-checked="${this.aiOn}" data-action="ai-toggle">
            <span class="switch__track"><span class="switch__thumb"></span></span>
            <span class="switch__label">${esc(this.aiOn ? t('aiOn') : t('aiEligibleOff'))}</span>
          </button>
          <p class="p-note">${esc(t('aiDescription'))}</p>
          ${this.aiOn ? `<p class="p-ai-source">${icon('sparkles', { size: 16 })}<span>${esc(t('aiSourceLine', { source: sourceLabel, target: targetLabel }))}</span></p>` : ''}
          ${this.aiError ? `<p class="p-note p-note--warn">${esc(t('aiUnavailable'))}</p>` : ''}
          <div class="p-popover__section">
            <span class="p-popover__label">${esc(t('aiStrength'))}</span>
            <div class="p-segment">
              ${[['subtle', t('strengthSubtle')], ['balanced', t('strengthBalanced')], ['strong', t('strengthStrong')]].map(([id, label]) =>
                `<button type="button" class="p-segment__btn ${this.aiStrength === id ? 'is-active' : ''}" data-action="ai-strength" data-strength="${id}">${esc(label)}</button>`).join('')}
            </div>
          </div>
          <button class="p-wide-btn" type="button" data-action="compare" ${this.aiOn ? '' : 'disabled'}>${icon('compare', { size: 18 })}<span>${esc(t('compareAI'))}</span></button>
          <p class="p-local-note">${icon('shield', { size: 14 })}<span>${esc(t('aiLocalNote'))}</span></p>`;
      }
      return `${this._popoverHead(t('aiUpscale'))}<div class="p-popover__body">${body}</div>`;
    }

    if (type === 'more') {
      const variants = this.item?.videos || [];
      const downloads = variants.map((variant) => {
        const size = formatSize(variant.size, lang);
        return `<a class="p-option p-option--download" href="${esc(variant.downloadUrl)}" download="${esc(fileNameFromPath(variant.path))}" data-download>
          <span class="p-option__main"><strong>${esc(variant.label || t('quality'))}</strong><span>${esc(size || t('downloadFile'))}</span></span>
          ${icon('download', { size: 18 })}
        </a>`;
      }).join('');
      const sleepOptions = [
        ['off', t('sleepOff')], ['15', t('sleep15')], ['30', t('sleep30')], ['45', t('sleep45')],
        ['60', t('sleep60')], ['end', t('sleepEndFilm')],
      ];
      const sleepChips = sleepOptions.map(([value, label]) =>
        `<button type="button" class="p-chip ${this.sleepChoice === value ? 'is-active' : ''}" data-action="sleep" data-sleep="${value}">${esc(label)}</button>`).join('');
      return `${this._popoverHead(t('moreOptions'))}
        <div class="p-popover__body">
          <div class="p-quick-row">
            <button class="p-quick-btn" type="button" data-action="minimize">${icon('minimize', { size: 18 })}<span>${esc(t('miniPlayer'))}</span></button>
            <button class="p-quick-btn" type="button" data-action="pip">${icon('pip', { size: 18 })}<span>${esc(t('pip'))}</span></button>
            <button class="p-quick-btn" type="button" data-action="compare" ${this.aiOn ? '' : 'disabled'}>${icon('compare', { size: 18 })}<span>${esc(t('compareAI'))}</span></button>
            <button class="p-quick-btn" type="button" data-action="share">${icon('share', { size: 18 })}<span>${esc(t('share'))}</span></button>
          </div>
          <div class="p-popover__section">
            <span class="p-popover__label">${esc(t('download'))}</span>
            <div class="p-list p-list--compact">${downloads || `<p class="p-note">${esc(t('noSources'))}</p>`}</div>
            <p class="p-local-note">${esc(t('downloadHint'))}</p>
          </div>
          <div class="p-popover__section">
            <span class="p-popover__label">${icon('sleep', { size: 15 })} ${esc(t('sleepTimer'))}</span>
            <div class="p-chips">${sleepChips}</div>
          </div>
          <div class="p-popover__section p-shortcuts">
            <span class="p-popover__label">${esc(t('shortcuts'))}</span>
            <p class="p-note">${esc(t('shortcutsKeyboard'))}</p>
          </div>
        </div>`;
    }
    return '';
  }

  /* ---------------------------------------------------------------- */
  /* Atualização de interface                                          */
  /* ---------------------------------------------------------------- */

  _refreshLabels() {
    for (const el of this.root.querySelectorAll('[data-i18n-aria]')) {
      const key = el.dataset.i18nAria;
      el.setAttribute('aria-label', t(key));
    }
    this.volumeInput?.setAttribute('aria-label', t('volume'));
  }

  refreshLanguage() {
    this._refreshLabels();
    this._updateHeader();
    this._updatePlayIcons();
    this._updateVolumeUI();
    this._updateSpeedLabel();
    this._updateMetaBadges();
    if (this.popoverType) this._rerenderPopover();
  }

  _updateHeader() {
    this.titleEl.textContent = this.item?.title || '';
    const bits = [];
    if (this.item?.year) bits.push(this.item.year);
    if (this.item?.curated) bits.push(t('curatedBadge'));
    else if (this.item?.id) bits.push(t('sourceArchive'));
    this.metaEl.textContent = bits.join(' · ');
    this._updateMiniUi();
    if (this.item) this.root.setAttribute('aria-label', this.item.title || t('videoArea'));
  }

  _updateMetaBadges() {
    if (!this.qualityBadgeEl) return;
    const label = this.variant?.label || '';
    this.qualityBadgeEl.hidden = !label;
    this.qualityBadgeEl.textContent = label;
    const targetLabel = heightLabel(this.upscaler?.target?.height || 1080);
    this.aiBadgeEl.hidden = !this.aiOn;
    if (this.aiOn) this.aiBadgeEl.innerHTML = `${icon('sparkles', { size: 13 })}<span>IA${targetLabel ? ` ${targetLabel}` : ''}</span>`;
    this._updateAiChip();
  }

  _updateAiChip() {
    if (!this.aiChip) return;
    this.aiChip.classList.toggle('is-on', this.aiOn);
    this.aiChip.classList.toggle('is-disabled', !this.aiAvailable);
    this.aiChipLabel.textContent = this.aiOn ? t('aiOn') : t('aiOff');
    this.aiChip.setAttribute('aria-label', t('aiUpscale'));
    this.qualityBtnLabel.textContent = this.variant?.label || t('quality');
    this.root.classList.toggle('is-ai', this.aiOn);
  }

  _updateRootState() {
    if (!this.root) return;
    this.root.classList.toggle('is-playing', this.playing);
    if (!this.playing) this.root.classList.remove('is-idle');
    this.stageEl.classList.toggle('is-ai', this.aiOn);
    this.video.classList.toggle('is-ai-source', this.aiOn);
    this.canvasEl.hidden = !this.aiOn;
  }

  _updatePlayIcons() {
    const playing = this.playing && !this.video.paused;
    for (const btn of this.root.querySelectorAll('.p-toggle-btn')) {
      btn.innerHTML = icon(playing ? 'pause' : 'play', { size: 22 });
      btn.setAttribute('aria-label', playing ? t('pause') : t('play'));
    }
    this.centerIconEl.innerHTML = icon('play', { size: 38 });
    this.root.classList.toggle('is-paused', !playing);
  }

  _updateVolumeUI() {
    const video = this.video;
    const muted = video.muted || video.volume === 0;
    if (this.muteBtn) {
      this.muteBtn.innerHTML = icon(muted ? 'volumeMute' : 'volume', { size: 21 });
      this.muteBtn.setAttribute('aria-label', muted ? t('unmute') : t('mute'));
    }
    const pct = Math.round((muted ? 0 : video.volume) * 100);
    if (this.volumeInput) {
      this.volumeInput.value = String(pct);
      this.volumeInput.style.setProperty('--val', `${pct}%`);
    }
  }

  _updateSpeedLabel() {
    const speed = this.video.playbackRate || 1;
    this.root.dataset.speed = String(speed);
  }

  _updateFullscreenButton() {
    if (!this.fullscreenBtn) return;
    const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
    this.fullscreenBtn.innerHTML = icon(active ? 'minimize' : 'maximize', { size: 21 });
    this.fullscreenBtn.setAttribute('aria-label', active ? t('exitFullscreen') : t('fullscreen'));
  }

  _updatePipButton() {
    // Sem estado visual persistente: o botão apenas alterna a janela flutuante.
  }

  _showLoading(text) {
    this.loadingTextEl.textContent = text || '';
    this.loadingEl.hidden = false;
    this.root.classList.add('is-loading');
  }

  _hideLoading() {
    this.loadingEl.hidden = true;
    this.root.classList.remove('is-loading');
  }

  _showControls(persist = false) {
    if (this.mode === 'closed') return;
    this.root.classList.remove('is-idle');
    clearTimeout(this._hideTimer);
    if (persist || !this.playing || this.popoverType || this.mode !== 'full') return;
    this._hideTimer = setTimeout(() => {
      if (this.mode === 'full' && this.playing && !this.popoverType && !this.scrubbing) {
        this.root.classList.add('is-idle');
      }
    }, 3200);
  }

  _hideControlsNow() {
    clearTimeout(this._hideTimer);
    if (this.mode === 'full' && this.playing && !this.popoverType && !this.scrubbing) {
      this.root.classList.add('is-idle');
    }
  }

  _startUiLoop() {
    if (this._uiLoopRunning) return;
    this._uiLoopRunning = true;
    const tick = () => {
      if (!this._uiLoopRunning) return;
      this._updatePlaybackUI();
      if (this.playing && !this.video.paused && !this.video.ended) {
        this._uiRaf = requestAnimationFrame(tick);
      } else {
        this._uiLoopRunning = false;
      }
    };
    this._uiRaf = requestAnimationFrame(tick);
  }

  _stopUiLoop() {
    this._uiLoopRunning = false;
    if (this._uiRaf != null) cancelAnimationFrame(this._uiRaf);
    this._uiRaf = null;
  }

  _updateBuffered() {
    const video = this.video;
    let end = 0;
    try {
      if (video.buffered && video.buffered.length) end = video.buffered.end(video.buffered.length - 1);
    } catch { end = 0; }
    const duration = this._effectiveDuration();
    const pct = duration > 0 ? clamp((end / duration) * 100, 0, 100) : 0;
    this.bufferedEl.style.width = `${pct}%`;
  }

  _effectiveDuration() {
    const d = this.video?.duration;
    if (Number.isFinite(d) && d > 0) return d;
    return this._lastEffectiveDuration || 0;
  }

  _updatePlaybackUI() {
    const video = this.video;
    const rawDuration = video.duration;
    const duration = (Number.isFinite(rawDuration) && rawDuration > 0) ? rawDuration : (this.duration || 0);
    this._lastEffectiveDuration = duration;
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const pct = duration > 0 ? clamp((current / duration) * 100, 0, 100) : 0;
    this.playedEl.style.width = `${pct}%`;
    const bufferedEnd = (() => {
      try {
        if (video.buffered && video.buffered.length) return video.buffered.end(video.buffered.length - 1);
      } catch { /* ignora */ }
      return 0;
    })();
    this.bufferedEl.style.width = duration > 0 ? `${clamp((bufferedEnd / duration) * 100, 0, 100)}%` : '0%';
    const forceHours = duration >= 3600;
    this.timeEl.textContent = `${formatTime(current, { forceHours })} / ${formatTime(duration, { forceHours })}`;
    this.progressEl.setAttribute('aria-valuemax', String(Math.round(duration)));
    this.progressEl.setAttribute('aria-valuenow', String(Math.round(current)));
    this.progressEl.setAttribute('aria-valuetext', `${formatTime(current, { forceHours })} / ${formatTime(duration, { forceHours })}`);
    this._updateCaption(current);
    if (this.playing && this.popoverType === 'ai') {
      // Mantém o texto de origem/duração coerente sem recriar o popover a cada quadro.
    }
  }

  /* ---------------------------------------------------------------- */
  /* Estados de erro e vazio                                           */
  /* ---------------------------------------------------------------- */

  _showError(message, { canRetry = true, canNext = false, hint = '', detail = '' } = {}) {
    this.error = true;
    this.playing = false;
    this._hideLoading();
    this._stopFrameLoop();
    this._stopUiLoop();
    this.root.classList.add('has-error');
    this.root.classList.remove('is-idle');
    this._updateRootState();
    this._updatePlayIcons();
    const archiveUrl = this.item?.sourceUrl || `https://archive.org/details/${encodeURIComponent(this.item?.id || '')}`;
    this.errorEl.hidden = false;
    this.errorEl.innerHTML = `
      <div class="error-state">
        <span class="error-state__icon">${icon('alert', { size: 30 })}</span>
        <h3 class="error-state__title">${esc(message)}</h3>
        ${hint ? `<p class="error-state__hint">${esc(hint)}</p>` : ''}
        ${detail ? `<p class="error-state__code">${esc(detail)}</p>` : ''}
        <div class="error-state__actions">
          ${canRetry ? `<button class="btn btn--primary" type="button" data-action="retry">${icon('replay', { size: 17 })}<span>${esc(t('retry'))}</span></button>` : ''}
          ${canNext ? `<button class="btn btn--ghost-light" type="button" data-action="next-quality">${esc(t('tryAnotherQuality'))}</button>` : ''}
        </div>
        <div class="error-state__links">
          <a class="text-link" href="${esc(archiveUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('openOnArchive'))} ${icon('external', { size: 14 })}</a>
          <button class="text-link" type="button" data-action="exit">${esc(t('closePlayer'))}</button>
        </div>
      </div>`;
  }

  _showNoSources(item) {
    this.error = true;
    this._hideLoading();
    this.root.classList.add('has-error');
    this.root.classList.remove('is-idle');
    this._updateRootState();
    this._updatePlayIcons();
    const archiveUrl = item?.sourceUrl || `https://archive.org/details/${encodeURIComponent(item?.id || '')}`;
    this.errorEl.hidden = false;
    this.errorEl.innerHTML = `
      <div class="error-state">
        <span class="error-state__icon">${icon('film', { size: 30 })}</span>
        <h3 class="error-state__title">${esc(t('noSources'))}</h3>
        <p class="error-state__hint">${esc(t('noSourcesHint'))}</p>
        <div class="error-state__actions">
          <a class="btn btn--ghost-light" href="${esc(archiveUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', { size: 17 })}<span>${esc(t('openOnArchive'))}</span></a>
          <button class="btn btn--primary" type="button" data-action="exit">${esc(t('closePlayer'))}</button>
        </div>
      </div>`;
  }

  /* ---------------------------------------------------------------- */
  /* Progresso e tempo assistido                                       */
  /* ---------------------------------------------------------------- */

  _saveProgress(force = false) {
    if (!this.item || !this.stub || !this.variant) return;
    const video = this.video;
    if (!video.getAttribute('src')) return;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : this.duration;
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    if (!duration || duration < 30) return;
    if (!force && Date.now() - this.lastSaved < 4500) return;
    if (this.ended) return;
    this.lastSaved = Date.now();
    if (current < 3) return;
    setProgress(this.stub, current, duration, false);
  }

  _flushWatch() {
    if (this.pendingWatch >= 1) {
      addWatchTime(this.pendingWatch);
      this.pendingWatch = 0;
    }
  }

  destroy() {
    try { clearInterval(this._watchTimer); } catch { /* ignora */ }
    this.close();
  }
}

/* ------------------------------------------------------------------ */
/* Parsers de legendas                                                */
/* ------------------------------------------------------------------ */

function parseTimestamp(value) {
  const text = String(value || '').trim().replace(',', '.');
  const parts = text.split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
}

function cleanCueText(text) {
  return String(text || '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

export function parseSubtitles(raw, format = 'srt') {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter((line) => line !== '');
    if (!lines.length) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0]) || /^STYLE\b/i.test(lines[0])) {
      if (lines.length === 1) continue;
      const timeIndex = lines.findIndex((l) => l.includes('-->'));
      if (timeIndex < 0) continue;
      lines.splice(0, timeIndex);
    }
    let index = 0;
    if (/^\d+$/.test(lines[0])) index = 1;
    const timing = lines[index] || '';
    const match = timing.match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/);
    if (!match) {
      const loose = timing.match(/(\d{1,2}:\d{2}:\d{2})\s*-->\s*(\d{1,2}:\d{2}:\d{2})/);
      if (!loose) continue;
      const startLoose = parseTimestamp(loose[1]);
      const endLoose = parseTimestamp(loose[2]);
      const contentLoose = cleanCueText(lines.slice(index + 1).join('\n'));
      if (contentLoose && Number.isFinite(startLoose) && Number.isFinite(endLoose)) cues.push({ start: startLoose, end: endLoose, text: contentLoose });
      continue;
    }
    const start = parseTimestamp(match[1]);
    const end = parseTimestamp(match[2]);
    const content = cleanCueText(lines.slice(index + 1).join('\n'));
    if (!content || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    cues.push({ start, end, text: content });
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

function findCue(cues, time) {
  let low = 0;
  let high = cues.length - 1;
  let candidate = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid].start <= time) {
      candidate = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (candidate < 0) return null;
  for (let i = candidate; i >= 0 && i >= candidate - 2; i -= 1) {
    const cue = cues[i];
    if (time >= cue.start && time <= cue.end) return cue;
  }
  return null;
}
