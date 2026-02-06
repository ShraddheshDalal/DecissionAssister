/**
 * Decision Intelligence System - Main Application Controller
 * Enhanced with Intelligence Layers: Time Decay, Lifecycle, Confidence, Timeline, Conflicts
 */

class DecisionApp {
    constructor() {
        // Initialize engines
        this.healthEngine = new HealthScoreEngine();
        this.insightsEngine = new InsightsEngine(this.healthEngine);
        this.copilot = new AICopilot(this.onNodeCreated.bind(this));
        
        // State
        this.decisions = [];
        this.activeDecision = null;
        this.activeSegment = 'all';
        this.currentPage = 'dashboard'; // Track current page
        this.contextMode = 'global'; // 'focused' | 'global'
        this.focusedDecision = null; // Decision being analyzed in focused mode
        this.sidebarCollapsed = localStorage.getItem('sidebarCollapsed') !== 'false'; // Default: collapsed
        
        // DOM Elements
        this.elements = {
            decisionList: document.getElementById('decisionList'),
            healthSummary: document.getElementById('healthSummary'),
            treeCanvas: document.getElementById('treeCanvas'),
            treeSvg: document.getElementById('treeSvg'),
            treeGroup: document.getElementById('treeGroup'),
            emptyState: document.getElementById('emptyState'),
            currentDecisionTitle: document.getElementById('currentDecisionTitle'),
            healthBadge: document.getElementById('healthBadge'),
            lifecycleBadge: document.getElementById('lifecycleBadge'),
            metaCreated: document.getElementById('metaCreated'),
            metaReviewed: document.getElementById('metaReviewed'),
            decisionActions: document.getElementById('decisionActions'),
            markReviewedBtn: document.getElementById('markReviewedBtn'),
            updateConfidenceBtn: document.getElementById('updateConfidenceBtn'),
            timelineSection: document.getElementById('timelineSection'),
            timelineEvents: document.getElementById('timelineEvents'),
            chatMessages: document.getElementById('chatMessages'),
            chatInput: document.getElementById('chatInput'),
            sendBtn: document.getElementById('sendBtn'),
            quickReplies: document.getElementById('quickReplies'),
            newDecisionBtn: document.getElementById('newDecisionBtn'),
            segmentTabs: document.querySelectorAll('.segment-tab'),
            zoomIn: document.getElementById('zoomIn'),
            zoomOut: document.getElementById('zoomOut'),
            centerTree: document.getElementById('centerTree')
        };
        
        // Bind events
        this.bindEvents();
        
        // Load saved decisions
        this.loadFromStorage();
        
        // Initial render
        this.renderDecisionList();
        this.updateHealthSummary();
        
        // Check for conflicts on load
        this.checkConflicts();
        
        
        // Render current page (dashboard by default)
        this.renderCurrentPage();
        
        // Initialize sidebar state
        this.updateSidebarState();
    }

    bindEvents() {
        // New decision button
        this.elements.newDecisionBtn.addEventListener('click', () => this.startNewDecision());
        
        // Chat input
        this.elements.chatInput.addEventListener('input', () => this.updateSendButton());
        this.elements.chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        
        // Send button
        this.elements.sendBtn.addEventListener('click', () => this.sendMessage());
        
        // Segment tabs
        this.elements.segmentTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.activeSegment = tab.dataset.segment;
                this.elements.segmentTabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.renderDecisionList();
            });
        });
        
        // Zoom controls
        this.elements.zoomIn.addEventListener('click', () => {
            if (this.activeDecision?.tree) {
                this.activeDecision.tree.setZoom(this.activeDecision.tree.zoom + 0.1);
            }
        });
        
        this.elements.zoomOut.addEventListener('click', () => {
            if (this.activeDecision?.tree) {
                this.activeDecision.tree.setZoom(this.activeDecision.tree.zoom - 0.1);
            }
        });
        
        this.elements.centerTree.addEventListener('click', () => {
            if (this.activeDecision?.tree) {
                const rect = this.elements.treeCanvas.getBoundingClientRect();
                this.activeDecision.tree.centerView(rect.width, rect.height);
            }
        });
        
        // Pan and zoom with mouse
        this.setupPanZoom();
        
        // Node selection event
        document.addEventListener('nodeSelected', (e) => this.onNodeSelected(e.detail));
        
        // Assumption status change event
        document.addEventListener('assumptionStatusChanged', (e) => {
            const { node, status } = e.detail;
            
            // Log to timeline
            this.logTimelineEvent('assumption_change', `Assumption "${node.label.split(':')[0]}" → ${status}`);
            
            // Show toast notification
            const statusLabels = { valid: 'Still True ✓', unsure: 'Unsure ?', broken: 'Broken ✗' };
            const statusColors = { valid: '🟢', unsure: '🟡', broken: '🔴' };
            this.showToast(statusColors[status], 'Assumption Updated', `"${node.label.split(':')[0]}" is now ${statusLabels[status]}`);
            
            // If broken, show drift alert in chat
            if (status === 'broken') {
                this.addChatMessage({
                    type: 'ai',
                    content: `⚠️ DRIFT ALERT: Assumption "${node.label}" is now BROKEN. This may invalidate your decision.`,
                    isAlert: true
                });
            }
            
            // Recalculate everything
            this.updateHealthBadge();
            this.updateLifecycleBadge();
            this.updateHealthSummary();
            this.renderDecisionList();
            this.renderTimeline();
            this.saveToStorage();
        });
        
        // Decision action buttons
        this.elements.markReviewedBtn?.addEventListener('click', () => this.markDecisionReviewed());
        this.elements.updateConfidenceBtn?.addEventListener('click', () => this.showConfidenceModal());
        document.getElementById('viewInsightsBtn')?.addEventListener('click', () => this.showInsightsModal());
        
        // Window resize
        window.addEventListener('resize', () => {
            if (this.activeDecision?.tree) {
                this.renderTree();
            }
        });
        
        // Navigation
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const page = item.dataset.page;
                this.navigateToPage(page);
            });
        });
        
        // Context Toggle
        document.querySelectorAll('.context-toggle .toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.mode;
                this.toggleContextMode(mode);
            });
        });
        
        // Hamburger Toggle
        const hamburgerBtn = document.getElementById('hamburgerToggle');
        if (hamburgerBtn) {
            hamburgerBtn.addEventListener('click', () => {
                this.toggleSidebar();
            });
        }
    }

    setupPanZoom() {
        let isPanning = false;
        let startX, startY;
        
        this.elements.treeSvg.addEventListener('mousedown', (e) => {
            if (e.target === this.elements.treeSvg || e.target === this.elements.treeGroup) {
                isPanning = true;
                startX = e.clientX - (this.activeDecision?.tree?.panX || 0);
                startY = e.clientY - (this.activeDecision?.tree?.panY || 0);
            }
        });
        
        this.elements.treeSvg.addEventListener('mousemove', (e) => {
            if (isPanning && this.activeDecision?.tree) {
                this.activeDecision.tree.setPan(
                    e.clientX - startX,
                    e.clientY - startY
                );
            }
        });
        
        this.elements.treeSvg.addEventListener('mouseup', () => isPanning = false);
        this.elements.treeSvg.addEventListener('mouseleave', () => isPanning = false);
        
        this.elements.treeSvg.addEventListener('wheel', (e) => {
            if (this.activeDecision?.tree) {
                e.preventDefault();
                const delta = e.deltaY > 0 ? -0.1 : 0.1;
                this.activeDecision.tree.setZoom(this.activeDecision.tree.zoom + delta);
            }
        });
    }

    startNewDecision() {
        // Reset copilot
        this.copilot.reset();
        
        const now = new Date().toISOString();
        const decision = {
            id: 'decision-' + Date.now(),
            title: 'New Decision',
            category: 'vendor',
            createdAt: now,
            tree: new DecisionTree('decision-' + Date.now()),
            health: {
                score: 100,
                lastReview: now,
                alerts: []
            },
            // Intelligence layer data
            lifecycle: 'fresh',
            initialConfidence: 100,
            currentConfidence: 100,
            timeline: [
                { type: 'created', message: 'Decision created', time: now }
            ]
        };
        
        this.decisions.push(decision);
        this.setActiveDecision(decision);
        
        // Start copilot conversation
        const welcome = this.copilot.startDecision(decision);
        this.clearChat();
        this.addChatMessage(welcome);
        
        setTimeout(() => {
            this.addChatMessage(this.copilot.getQuestionMessage());
        }, 500);
        
        this.renderDecisionList();
        this.saveToStorage();
    }

    setActiveDecision(decision) {
        this.activeDecision = decision;
        
        // Set focused decision and switch to focused mode
        this.focusedDecision = decision;
        this.contextMode = 'focused';
        this.updateContextToggle();
        
        // Update UI
        this.elements.currentDecisionTitle.textContent = decision.title;
        this.elements.emptyState.classList.add('hidden');
        
        // Show action buttons and timeline for existing decisions
        const hasTree = decision.tree?.root;
        if (this.elements.decisionActions) {
            this.elements.decisionActions.style.display = hasTree ? 'flex' : 'none';
        }
        if (this.elements.timelineSection) {
            this.elements.timelineSection.style.display = hasTree ? 'block' : 'none';
        }
        
        // Update meta info
        this.updateDecisionMeta();
        
        // Update health and lifecycle badges
        this.updateHealthBadge();
        this.updateLifecycleBadge();
        this.updateInsightSummary();
        
        // Render tree and timeline
        this.renderTree();
        this.renderTimeline();
        
        // Update decision list selection
        document.querySelectorAll('.decision-card').forEach(card => {
            card.classList.toggle('active', card.dataset.id === decision.id);
        });
        
        // Re-render Dashboard or Insights if currently viewing them
        if (this.currentPage === 'dashboard') {
            this.renderDashboard();
        } else if (this.currentPage === 'insights') {
            this.renderInsightsPage();
        }
    }

    // ==========================================
    // TIME DECAY & LIFECYCLE LOGIC
    // ==========================================
    
    calculateLifecycleState(decision) {
        const health = this.healthEngine.calculate(decision);
        const daysSinceReview = this.getDaysSince(decision.health?.lastReview || decision.createdAt);
        const daysSinceCreation = this.getDaysSince(decision.createdAt);
        
        // Check for broken assumptions
        const assumptions = decision.tree?.getNodesByType('assumption') || [];
        const brokenCount = assumptions.filter(a => a.assumptionStatus === 'broken').length;
        
        // Determine lifecycle state
        if (brokenCount > 0 || health.score < 40) {
            return 'stale';
        }
        if (health.score < 60 || daysSinceReview > 30) {
            return 'at-risk';
        }
        if (daysSinceCreation < 3) {
            return 'fresh';
        }
        if (health.score >= 70 && daysSinceReview < 14) {
            return 'stable';
        }
        if (daysSinceReview > 14) {
            return 'at-risk';
        }
        
        return 'stable';
    }
    
    updateLifecycleBadge() {
        if (!this.activeDecision || !this.elements.lifecycleBadge) return;
        
        const state = this.calculateLifecycleState(this.activeDecision);
        this.activeDecision.lifecycle = state;
        
        const badge = this.elements.lifecycleBadge;
        badge.className = `lifecycle-badge ${state}`;
        badge.querySelector('.lifecycle-state').textContent = state.replace('-', ' ');
        
        // Improvement 4: Lifecycle tooltips
        const tooltips = {
            fresh: 'Recently reviewed and stable',
            stable: 'Decision assumptions holding',
            'at-risk': 'Some signals weakening',
            stale: 'Needs review soon'
        };
        badge.title = tooltips[state] || '';
    }
    
    // Improvement 1: Dynamic Insight Summary Text
    updateInsightSummary() {
        if (!this.activeDecision || !document.getElementById('healthSummaryText')) return;
        
        const d = this.activeDecision;
        const assumptions = d.tree?.getNodesByType('assumption') || [];
        const brokenCount = assumptions.filter(a => a.assumptionStatus === 'broken').length;
        const unsureCount = assumptions.filter(a => a.assumptionStatus === 'unsure').length;
        const daysSinceReview = this.getDaysSince(d.health?.lastReview || d.createdAt);
        const currentConf = d.currentConfidence || 100;
        const initialConf = d.initialConfidence || 100;
        
        let summary = 'Stable decision logic';
        
        if (brokenCount > 0) {
            summary = `${brokenCount} assumptions broken • Urgent review`;
        } else if (unsureCount > 0) {
            summary = `${unsureCount} assumptions weakening • Review recommended`;
        } else if (currentConf < initialConf - 10) {
            summary = `Confidence declining • Monitor closely`;
        } else if (daysSinceReview > 7) {
            summary = `Review recommended • Date approaching`;
        }
        
        document.getElementById('healthSummaryText').textContent = summary;
        
        // Improvement 3: Conflict Indicator
        const conflicts = this.detectConflicts();
        const hasConflict = conflicts.some(c => c.d1 === d.title || c.d2 === d.title);
        const indicator = document.getElementById('conflictIndicator');
        if (indicator) {
            indicator.style.display = hasConflict ? 'inline-block' : 'none';
        }
    }

    updateDecisionMeta() {
        if (!this.activeDecision) return;
        
        const created = new Date(this.activeDecision.createdAt);
        const reviewed = this.activeDecision.health?.lastReview 
            ? new Date(this.activeDecision.health.lastReview)
            : created;
        
        const daysSinceReview = this.getDaysSince(reviewed);
        
        if (this.elements.metaCreated) {
            this.elements.metaCreated.textContent = `Created ${this.formatRelativeDate(created)}`;
        }
        
        if (this.elements.metaReviewed) {
            this.elements.metaReviewed.textContent = `Reviewed ${this.formatRelativeDate(reviewed)}`;
            this.elements.metaReviewed.classList.toggle('overdue', daysSinceReview > 7);
        }
    }

    markDecisionReviewed() {
        if (!this.activeDecision) return;
        
        const now = new Date().toISOString();
        this.activeDecision.health.lastReview = now;
        
        // Log to timeline
        this.logTimelineEvent('reviewed', 'Decision marked as reviewed');
        
        // Update UI
        this.updateDecisionMeta();
        this.updateHealthBadge();
        this.updateLifecycleBadge();
        this.renderDecisionList();
        this.renderTimeline();
        
        this.showToast('✓', 'Reviewed', 'Decision marked as reviewed');
        this.saveToStorage();
    }

    // ==========================================
    // CONFIDENCE EVOLUTION
    // ==========================================
    
    showConfidenceModal() {
        if (!this.activeDecision) return;
        
        const currentConf = this.activeDecision.currentConfidence || 100;
        
        // Create modal
        const modal = document.createElement('div');
        modal.className = 'confidence-modal';
        modal.innerHTML = `
            <div class="confidence-modal-content">
                <h3>Update Confidence</h3>
                <p style="font-size: 12px; color: var(--color-text-muted); margin-bottom: 16px;">
                    Current: ${currentConf}%
                </p>
                <input type="range" class="confidence-slider" min="0" max="100" value="${currentConf}" id="confidenceSlider">
                <p style="text-align: center; font-size: 18px; font-weight: bold; margin: 8px 0;">
                    <span id="confidenceValue">${currentConf}</span>%
                </p>
                <div class="confidence-modal-buttons">
                    <button class="btn-cancel" id="cancelConfidence">Cancel</button>
                    <button class="btn-confirm" id="confirmConfidence">Update</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        const slider = modal.querySelector('#confidenceSlider');
        const valueDisplay = modal.querySelector('#confidenceValue');
        
        slider.addEventListener('input', () => {
            valueDisplay.textContent = slider.value;
        });
        
        modal.querySelector('#cancelConfidence').addEventListener('click', () => {
            modal.remove();
        });
        
        modal.querySelector('#confirmConfidence').addEventListener('click', () => {
            const newConf = parseInt(slider.value);
            this.updateConfidence(newConf);
            modal.remove();
        });
        
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.remove();
        });
    }
    
    // ==========================================
    // DECISION INSIGHTS MODAL
    // ==========================================
    
    showInsightsModal() {
        if (!this.activeDecision) return;
        
        const insights = this.generateInsights();
        
        const modal = document.createElement('div');
        modal.className = 'insights-modal';
        modal.innerHTML = `
            <div class="insights-card">
                <div class="insights-header">
                    <h3>💡 Decision Insights</h3>
                    <button class="insights-close" id="closeInsights">×</button>
                </div>
                <div class="insights-body">
                    ${this.renderInsightSection('📊 Health Summary', insights.healthSummary)}
                    ${this.renderInsightSection('🔍 Assumption Status', insights.assumptionStatus)}
                    ${this.renderInsightSection('⚠️ Drift Indicators', insights.driftIndicators)}
                    ${this.renderInsightSection('⚡ Conflict Alerts', insights.conflictAlerts)}
                    ${this.renderInsightSection('🕒 Time Awareness', insights.timeAwareness)}
                    ${insights.silentRisk ? this.renderInsightSection('🚨 Silent Risk', insights.silentRisk) : ''}
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        modal.querySelector('#closeInsights').addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.remove();
        });
    }
    
    generateInsights() {
        const d = this.activeDecision;
        const health = this.healthEngine.calculate(d);
        const lifecycle = this.calculateLifecycleState(d);
        const daysSinceReview = this.getDaysSince(d.health?.lastReview || d.createdAt);
        const daysSinceCreation = this.getDaysSince(d.createdAt);
        
        // Assumptions
        const assumptions = d.tree?.getNodesByType('assumption') || [];
        const validCount = assumptions.filter(a => a.assumptionStatus === 'valid').length;
        const unsureCount = assumptions.filter(a => a.assumptionStatus === 'unsure').length;
        const brokenCount = assumptions.filter(a => a.assumptionStatus === 'broken').length;
        
        // Confidence trend
        const initialConf = d.initialConfidence || 100;
        const currentConf = d.currentConfidence || 100;
        const confTrend = currentConf < initialConf ? 'down' : (currentConf > initialConf ? 'up' : 'stable');
        
        // Conflicts within this decision (between vendors)
        const internalConflicts = this.healthEngine.detectInternalConflicts(d);
        
        return {
            healthSummary: this.buildHealthSummaryInsight(health, lifecycle, confTrend, currentConf),
            assumptionStatus: this.buildAssumptionInsight(validCount, unsureCount, brokenCount, assumptions.length),
            driftIndicators: this.buildDriftInsight(brokenCount, unsureCount, confTrend, health.score, initialConf, currentConf),
            conflictAlerts: this.buildConflictInsight(internalConflicts),
            timeAwareness: this.buildTimeInsight(daysSinceReview, daysSinceCreation),
            silentRisk: this.buildSilentRiskInsight(daysSinceCreation, daysSinceReview, currentConf, health.score)
        };
    }
    
    buildHealthSummaryInsight(health, lifecycle, confTrend, currentConf) {
        const statusClass = health.score >= 80 ? 'healthy' : (health.score >= 50 ? 'warning' : 'danger');
        const trendIcon = confTrend === 'down' ? '↓' : (confTrend === 'up' ? '↑' : '→');
        const trendClass = confTrend === 'down' ? 'danger' : (confTrend === 'up' ? 'healthy' : 'neutral');
        
        return `
            <div class="insight-stat">
                <span class="insight-stat-value insight-${statusClass}">${health.score}</span>
                <span class="insight-stat-label">Health Score</span>
            </div>
            <div class="insight-stat">
                <span class="insight-badge ${lifecycle}">${lifecycle.replace('-', ' ')}</span>
                <span class="insight-stat-label">Lifecycle</span>
            </div>
            <div class="insight-stat">
                <span class="insight-stat-value insight-${trendClass}">${currentConf}% ${trendIcon}</span>
                <span class="insight-stat-label">Confidence</span>
            </div>
        `;
    }
    
    buildAssumptionInsight(valid, unsure, broken, total) {
        if (total === 0) {
            return `<div class="insight-content insight-neutral">No assumptions captured yet</div>`;
        }
        
        const parts = [];
        if (valid > 0) parts.push(`<span class="insight-healthy">${valid} valid</span>`);
        if (unsure > 0) parts.push(`<span class="insight-warning">${unsure} unsure</span>`);
        if (broken > 0) parts.push(`<span class="insight-danger">${broken} broken</span>`);
        
        return `<div class="insight-content">${parts.join(' • ')}</div>`;
    }
    
    buildDriftInsight(broken, unsure, confTrend, healthScore, initialConf, currentConf) {
        const issues = [];
        
        if (broken > 0) issues.push('Assumptions invalidated');
        if (confTrend === 'down' && (initialConf - currentConf) > 15) issues.push('Confidence dropped significantly');
        if (unsure > 0) issues.push('Assumptions need verification');
        if (healthScore < 60) issues.push('Health declining');
        
        if (issues.length === 0) {
            return `<div class="drift-indicator stable">✓ Decision logic remains stable</div>`;
        }
        
        const severity = broken > 0 || healthScore < 40 ? 'critical' : 'weakening';
        const label = severity === 'critical' ? '⚠️ Decision logic compromised' : '⚡ Decision logic weakening';
        
        return `
            <div class="drift-indicator ${severity}">${label}</div>
            <ul class="insight-list" style="margin-top: 8px;">
                ${issues.map(i => `<li>${i}</li>`).join('')}
            </ul>
        `;
    }
    
    buildConflictInsight(conflicts) {
        if (conflicts.length === 0) {
            return `<div class="insight-content insight-healthy">✓ No internal conflicts detected</div>`;
        }
        
        return conflicts.map(c => {
            return `<div class="insight-content insight-warning">⚡ ${this.escapeHtml(c.message)}</div>`;
        }).join('');
    }
    
    buildTimeInsight(daysSinceReview, daysSinceCreation) {
        let content = `<div class="insight-content">`;
        
        if (daysSinceReview === 0) {
            content += `<span class="insight-healthy">✓ Reviewed today</span>`;
        } else if (daysSinceReview <= 7) {
            content += `Last reviewed ${daysSinceReview} day${daysSinceReview > 1 ? 's' : ''} ago`;
        } else if (daysSinceReview <= 14) {
            content += `<span class="insight-warning">Last reviewed ${daysSinceReview} days ago</span>`;
        } else {
            content += `<span class="insight-danger">Last reviewed ${daysSinceReview} days ago</span>`;
        }
        
        content += `</div>`;
        
        if (daysSinceReview > 7) {
            content += `<div class="insight-content insight-warning" style="margin-top: 4px;">📋 Review recommended</div>`;
        }
        
        return content;
    }
    
    buildSilentRiskInsight(daysOld, daysSinceReview, confidence, healthScore) {
        const isOld = daysOld > 14;
        const isLowConfidence = confidence < 60;
        const isStale = daysSinceReview > 14;
        const isLowHealth = healthScore < 60;
        
        if ((isOld && isStale) || (isLowConfidence && isStale) || (isOld && isLowHealth)) {
            return `
                <div class="drift-indicator critical">
                    🚨 Potential silent failure risk
                </div>
                <div class="insight-content insight-neutral" style="margin-top: 8px; font-size: 12px;">
                    This decision may be drifting without attention. Consider a thorough review.
                </div>
            `;
        }
        
        return null;
    }
    
    detectConflicts() {
        if (this.decisions.length < 2) return [];
        
        const conflicts = [];
        
        for (let i = 0; i < this.decisions.length; i++) {
            for (let j = i + 1; j < this.decisions.length; j++) {
                const d1 = this.decisions[i];
                const d2 = this.decisions[j];
                
                const p1 = d1.tree?.getNodesByType('priority')?.[0]?.value?.toLowerCase();
                const p2 = d2.tree?.getNodesByType('priority')?.[0]?.value?.toLowerCase();
                
                if (p1 && p2) {
                    if ((p1 === 'cost' && p2 === 'quality') || (p1 === 'quality' && p2 === 'cost') ||
                        (p1 === 'speed' && p2 === 'quality') || (p1 === 'quality' && p2 === 'speed')) {
                        conflicts.push({ d1: d1.title, d2: d2.title });
                    }
                }
            }
        }
        
        return conflicts;
    }
    
    renderInsightSection(title, content) {
        if (!content) return '';
        return `
            <div class="insight-section">
                <div class="insight-section-title">${title}</div>
                ${content}
            </div>
        `;
    }
    
    updateConfidence(newValue) {
        if (!this.activeDecision) return;
        
        const oldValue = this.activeDecision.currentConfidence || 100;
        this.activeDecision.currentConfidence = newValue;
        
        // Log to timeline
        this.logTimelineEvent('confidence_change', `Confidence: ${oldValue}% → ${newValue}%`);
        
        // Show alert if dropped significantly
        if (newValue < oldValue - 20) {
            this.addChatMessage({
                type: 'ai',
                content: `⚠️ Confidence dropped from ${oldValue}% to ${newValue}%. Consider reviewing your assumptions.`,
                isAlert: true
            });
        }
        
        // Update UI
        this.updateHealthBadge();
        this.updateLifecycleBadge();
        this.renderTimeline();
        this.showToast('📊', 'Confidence Updated', `Now at ${newValue}%`);
        this.saveToStorage();
    }

    // ==========================================
    // DECISION TIMELINE
    // ==========================================
    
    logTimelineEvent(type, message) {
        if (!this.activeDecision) return;
        
        if (!this.activeDecision.timeline) {
            this.activeDecision.timeline = [];
        }
        
        this.activeDecision.timeline.unshift({
            type,
            message,
            time: new Date().toISOString()
        });
        
        // Keep max 50 events
        if (this.activeDecision.timeline.length > 50) {
            this.activeDecision.timeline = this.activeDecision.timeline.slice(0, 50);
        }
    }
    
    renderTimeline() {
        if (!this.elements.timelineEvents || !this.activeDecision) return;
        
        const timeline = this.activeDecision.timeline || [];
        
        const icons = {
            created: '🆕',
            reviewed: '✓',
            assumption_change: '🔄',
            confidence_change: '📊',
            node_added: '➕'
        };
        
        this.elements.timelineEvents.innerHTML = timeline.slice(0, 10).map(event => `
            <div class="timeline-event">
                <span class="timeline-event-icon">${icons[event.type] || '•'}</span>
                <span class="timeline-event-text">${this.escapeHtml(event.message)}</span>
                <span class="timeline-event-time">${this.formatRelativeDate(new Date(event.time))}</span>
            </div>
        `).join('');
    }

    // ==========================================
    // CONFLICT DETECTION
    // ==========================================
    
    checkConflicts() {
        if (this.decisions.length < 2) return;
        
        const conflicts = [];
        
        for (let i = 0; i < this.decisions.length; i++) {
            for (let j = i + 1; j < this.decisions.length; j++) {
                const d1 = this.decisions[i];
                const d2 = this.decisions[j];
                
                // Get priorities
                const p1 = d1.tree?.getNodesByType('priority')?.[0]?.value?.toLowerCase();
                const p2 = d2.tree?.getNodesByType('priority')?.[0]?.value?.toLowerCase();
                
                if (p1 && p2) {
                    // Cost vs Quality conflict
                    if ((p1 === 'cost' && p2 === 'quality') || (p1 === 'quality' && p2 === 'cost')) {
                        conflicts.push({
                            d1: d1.title,
                            d2: d2.title,
                            type: 'cost-vs-quality',
                            message: `"${d1.title}" prioritizes ${p1} while "${d2.title}" prioritizes ${p2}`
                        });
                    }
                    // Speed vs Quality conflict
                    if ((p1 === 'speed' && p2 === 'quality') || (p1 === 'quality' && p2 === 'speed')) {
                        conflicts.push({
                            d1: d1.title,
                            d2: d2.title,
                            type: 'speed-vs-quality',
                            message: `"${d1.title}" prioritizes ${p1} while "${d2.title}" prioritizes ${p2}`
                        });
                    }
                }
            }
        }
        
        // Show conflict alerts in chat
        if (conflicts.length > 0 && this.activeDecision) {
            setTimeout(() => {
                conflicts.forEach(conflict => {
                    this.addChatMessage({
                        type: 'ai',
                        content: `⚡ STRATEGIC CONFLICT: ${conflict.message}. These decisions may work against each other.`,
                        isConflict: true
                    });
                });
            }, 1000);
        }
        
        return conflicts;
    }

    // ==========================================
    // DECISION LIST & RENDERING
    // ==========================================

    renderDecisionList() {
        let filtered = this.decisions;
        
        if (this.activeSegment !== 'all') {
            filtered = this.decisions.filter(d => d.category === this.activeSegment);
        }
        
        this.elements.decisionList.innerHTML = filtered.map(decision => {
            const health = this.healthEngine.calculate(decision);
            const healthClass = this.healthEngine.getHealthClass(health.score);
            const isActive = this.activeDecision?.id === decision.id;
            const lifecycle = this.calculateLifecycleState(decision);
            
            return `
                <div class="decision-card ${healthClass} ${isActive ? 'active' : ''}" 
                     data-id="${decision.id}">
                    <div class="decision-card-title">${this.escapeHtml(decision.title)}</div>
                    <div class="decision-card-meta">
                        <span class="decision-card-score">
                            <span class="health-dot ${healthClass}"></span>
                            ${health.score}
                        </span>
                        <span class="lifecycle-badge ${lifecycle}" style="padding: 2px 6px; font-size: 9px;">
                            ${lifecycle.replace('-', ' ')}
                        </span>
                        <span>${this.formatDate(decision.createdAt)}</span>
                    </div>
                </div>
            `;
        }).join('');
        
        // Bind click events
        this.elements.decisionList.querySelectorAll('.decision-card').forEach(card => {
            card.addEventListener('click', () => {
                const decision = this.decisions.find(d => d.id === card.dataset.id);
                if (decision) {
                    this.setActiveDecision(decision);
                    
                    if (decision.tree.root && !this.copilot.isActive) {
                        this.showDecisionReview(decision);
                    }
                }
            });
        });
    }

    renderTree() {
        if (!this.activeDecision?.tree) return;
        
        this.activeDecision.tree.render(this.elements.treeGroup);
        
        setTimeout(() => {
            const rect = this.elements.treeCanvas.getBoundingClientRect();
            this.activeDecision.tree.centerView(rect.width, rect.height);
        }, 100);
    }

    updateHealthBadge() {
        if (!this.activeDecision) return;
        
        const health = this.healthEngine.calculate(this.activeDecision);
        const badge = this.elements.healthBadge;
        
        badge.querySelector('.health-score').textContent = health.score;
        badge.className = `health-badge ${health.status}`;
    }

    updateHealthSummary() {
        const total = this.decisions.length;
        const healthy = this.decisions.filter(d => {
            const h = this.healthEngine.calculate(d);
            return h.score >= 80;
        }).length;
        
        let statusClass = 'healthy';
        if (healthy < total / 2) statusClass = 'warning';
        if (healthy === 0 && total > 0) statusClass = 'danger';
        
        this.elements.healthSummary.innerHTML = `
            <span class="health-dot ${statusClass}"></span>
            <span>${total} decision${total !== 1 ? 's' : ''} tracked</span>
        `;
    }

    // ==========================================
    // CHAT FUNCTIONALITY
    // ==========================================
    
    sendMessage() {
        const input = this.elements.chatInput;
        const message = input.value.trim();
        
        if (!message) return;
        
        this.addChatMessage({ type: 'user', content: message });
        input.value = '';
        this.updateSendButton();
        
        if (this.copilot.isActive) {
            const response = this.copilot.processAnswer(message);
            
            if (response) {
                setTimeout(() => {
                    const confirmation = this.copilot.getConfirmationMessage(response);
                    this.addChatMessage(confirmation);
                    
                    if (this.copilot.responses?.goal && this.activeDecision) {
                        this.activeDecision.title = this.copilot.responses.goal;
                        this.elements.currentDecisionTitle.textContent = this.copilot.responses.goal;
                        this.renderDecisionList();
                    }
                    
                    if (response.type === 'recommendation') {
                        setTimeout(() => {
                            this.renderRecommendation(response.content);
                            
                            // Show actions and timeline now that decision is complete
                            if (this.elements.decisionActions) {
                                this.elements.decisionActions.style.display = 'flex';
                            }
                            if (this.elements.timelineSection) {
                                this.elements.timelineSection.style.display = 'block';
                            }
                            
                            this.logTimelineEvent('created', 'Initial decision captured');
                            this.renderTree();
                            this.renderTimeline();
                            this.updateLifecycleBadge();
                            this.updateDecisionMeta();
                            this.checkConflicts();
                            this.saveToStorage();
                        }, 400);
                    } else {
                        setTimeout(() => {
                            const nextQ = this.copilot.getQuestionMessage();
                            if (nextQ) this.addChatMessage(nextQ);
                            this.updateHealthBadge();
                            this.renderTree();
                            this.saveToStorage();
                        }, 400);
                    }
                }, 300);
            }
        }
    }

    renderRecommendation(rec) {
        const container = this.elements.chatMessages;
        const div = document.createElement('div');
        div.className = 'message ai recommendation-message';
        
        div.innerHTML = `
            <div class="message-avatar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2a10 10 0 1 0 10 10H12V2z"></path>
                </svg>
            </div>
            <div class="message-content recommendation-content">
                <div class="recommendation-header">
                    <span class="recommendation-icon">🎯</span>
                    <span class="recommendation-title">AI Recommendation</span>
                </div>
                
                <div class="recommendation-winner">
                    <div class="winner-label">Best Choice</div>
                    <div class="winner-name">${this.escapeHtml(rec.winner)}</div>
                    <div class="winner-score">Score: ${rec.winnerScore}/100</div>
                </div>
                
                ${rec.runnerUp ? `
                <div class="recommendation-runnerup">
                    Runner-up: <strong>${this.escapeHtml(rec.runnerUp)}</strong> (${rec.runnerUpScore}/100)
                </div>
                ` : ''}
                
                <div class="recommendation-section">
                    <div class="section-title">💡 Why ${this.escapeHtml(rec.winner)}?</div>
                    <ul class="reasoning-list">
                        ${rec.reasoning.map(r => `<li>${this.escapeHtml(r)}</li>`).join('')}
                    </ul>
                </div>
                
                <div class="recommendation-section">
                    <div class="section-title">✅ Positive Outcomes</div>
                    <ul class="positive-list">
                        ${rec.consequences.positive.map(p => `<li>${this.escapeHtml(p)}</li>`).join('')}
                    </ul>
                </div>
                
                <div class="recommendation-section">
                    <div class="section-title">⚠️ Watch Out For</div>
                    <ul class="negative-list">
                        ${rec.consequences.negative.map(n => `<li>${this.escapeHtml(n)}</li>`).join('')}
                    </ul>
                </div>
                
                <div class="recommendation-section">
                    <div class="section-title">🔮 Long-term Considerations</div>
                    <ul class="longterm-list">
                        ${rec.consequences.longTerm.map(l => `<li>${this.escapeHtml(l)}</li>`).join('')}
                    </ul>
                </div>
                
                <div class="all-scores">
                    <div class="scores-title">All Vendor Scores</div>
                    <div class="scores-grid">
                        ${rec.scores.map(s => `
                            <div class="score-item ${s.name === rec.winner ? 'winner' : ''}">
                                <span class="score-name">${this.escapeHtml(s.name)}</span>
                                <span class="score-value">${s.score}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
        
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
        this.elements.quickReplies.innerHTML = '';
    }

    addChatMessage(message) {
        if (!message) return;
        
        const container = this.elements.chatMessages;
        const div = document.createElement('div');
        div.className = `message ${message.type}${message.isConflict ? ' conflict-alert' : ''}`;
        
        div.innerHTML = `
            <div class="message-avatar">
                ${message.type === 'ai' ? `
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2a10 10 0 1 0 10 10H12V2z"></path>
                    </svg>
                ` : `
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="8" r="4"></circle>
                        <path d="M20 21a8 8 0 1 0-16 0"></path>
                    </svg>
                `}
            </div>
            <div class="message-content">
                <span class="message-text">${this.escapeHtml(message.content)}</span>
                ${message.context ? `<div class="message-context">${this.escapeHtml(message.context)}</div>` : ''}
                ${message.progress ? `
                    <div class="message-progress">
                        Vendor ${message.progress.vendor}/${message.progress.totalVendors} • 
                        Question ${message.progress.question}/${message.progress.totalQuestions}
                    </div>
                ` : ''}
            </div>
        `;
        
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
        
        if (message.quickReplies && message.quickReplies.length > 0) {
            this.renderQuickReplies(message.quickReplies);
        } else {
            this.elements.quickReplies.innerHTML = '';
        }
    }

    renderQuickReplies(replies) {
        this.elements.quickReplies.innerHTML = replies.map(reply => 
            `<button class="quick-reply-btn">${this.escapeHtml(reply)}</button>`
        ).join('');
        
        this.elements.quickReplies.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                this.elements.chatInput.value = btn.textContent;
                this.updateSendButton();
                this.sendMessage();
            });
        });
    }

    clearChat() {
        this.elements.chatMessages.innerHTML = '';
        this.elements.quickReplies.innerHTML = '';
    }

    updateSendButton() {
        this.elements.sendBtn.disabled = !this.elements.chatInput.value.trim();
    }

    showDecisionReview(decision) {
        this.clearChat();
        
        const health = this.healthEngine.calculate(decision);
        const lifecycle = this.calculateLifecycleState(decision);
        const insights = this.insightsEngine.analyzeDecision(decision);
        
        this.addChatMessage({
            type: 'ai',
            content: `Reviewing "${decision.title}". Health: ${health.score}/100 • Lifecycle: ${lifecycle.replace('-', ' ')}`
        });
        
        if (insights.length > 0) {
            setTimeout(() => {
                insights.forEach((insight, i) => {
                    setTimeout(() => {
                        this.addChatMessage({
                            type: 'ai',
                            content: `${insight.icon} ${insight.title}: ${insight.message}`
                        });
                    }, i * 400);
                });
            }, 500);
        }
    }

    onNodeCreated(node, decision) {
        this.logTimelineEvent('node_added', `Added: ${node.type}`);
        this.renderTree();
        this.updateHealthBadge();
        
        if (node.type === 'risk') {
            this.showToast('⚠️', 'Risk Captured', `"${node.label}" added`);
        }
    }

    showToast(icon, title, message) {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerHTML = `
            <span class="toast-icon">${icon}</span>
            <span class="toast-text"><strong>${title}</strong>: ${message}</span>
        `;
        container.appendChild(toast);
        
        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    onNodeSelected(node) {
        console.log('Node selected:', node);
    }

    // ==========================================
    // STORAGE
    // ==========================================
    
    saveToStorage() {
        const data = this.decisions.map(d => ({
            ...d,
            tree: d.tree.toJSON()
        }));
        localStorage.setItem('decisionIntelligence_decisions', JSON.stringify(data));
    }

    loadFromStorage() {
        try {
            const data = localStorage.getItem('decisionIntelligence_decisions');
            if (data) {
                const parsed = JSON.parse(data);
                this.decisions = parsed.map(d => ({
                    ...d,
                    tree: DecisionTree.fromJSON(d.tree)
                }));
            }
        } catch (e) {
            console.error('Failed to load decisions:', e);
            this.decisions = [];
        }
    }

    // ==========================================
    // UTILITIES
    // ==========================================
    
    getDaysSince(dateStr) {
        const date = new Date(dateStr);
        return Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
    }
    
    formatRelativeDate(date) {
        const now = new Date();
        const diff = Math.floor((now - date) / 1000);
        
        if (diff < 60) return 'just now';
        if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
        if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
        
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDate(dateStr) {
        const date = new Date(dateStr);
        const now = new Date();
        const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
        
        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    
    // ==========================================
    // PAGE NAVIGATION & ROUTING
    // ==========================================
    
    navigateToPage(pageName) {
        this.currentPage = pageName;
        
        // Update active nav item
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.page === pageName);
        });
        
        // Update active page
        document.querySelectorAll('.page').forEach(page => {
            page.classList.remove('active');
        });
        
        const targetPage = document.getElementById(`${pageName}Page`);
        if (targetPage) {
            targetPage.classList.add('active');
        }
        
        // Render page content
        this.renderCurrentPage();
    }
    
    toggleContextMode(mode) {
        // If trying to switch to focused mode without a decision selected
        if (mode === 'focused' && !this.focusedDecision) {
            alert('Please select a decision first');
            return;
        }
        
        this.contextMode = mode;
        this.updateContextToggle();
        
        // Re-render current page with new context
        this.renderCurrentPage();
        
        // Save preference
        localStorage.setItem('contextMode', mode);
    }
    
    updateContextToggle() {
        // Update all toggle buttons across pages
        document.querySelectorAll('.context-toggle .toggle-btn').forEach(btn => {
            const isActive = btn.dataset.mode === this.contextMode;
            btn.classList.toggle('active', isActive);
        });
    }
    
    // ==========================================
    // SIDEBAR TOGGLE
    // ==========================================
    
    toggleSidebar() {
        this.sidebarCollapsed = !this.sidebarCollapsed;
        this.updateSidebarState();
        localStorage.setItem('sidebarCollapsed', this.sidebarCollapsed);
        
        // Re-render tree if on decisions page to adjust to new width
        if (this.currentPage === 'decisions' && this.activeDecision?.tree) {
            setTimeout(() => {
                this.renderTree();
            }, 260); // Wait for animation to complete
        }
    }
    
    updateSidebarState() {
        const sidebar = document.querySelector('.sidebar');
        if (sidebar) {
            if (this.sidebarCollapsed) {
                sidebar.classList.add('collapsed');
            } else {
                sidebar.classList.remove('collapsed');
            }
        }
    }
    
    renderCurrentPage() {
        switch(this.currentPage) {
            case 'dashboard':
                this.renderDashboard();
                break;
            case 'decisions':
                // Already rendered through existing methods
                break;
            case 'insights':
                this.renderInsightsPage();
                break;
            case 'timeline':
                this.renderTimelinePage();
                break;
        }
    }
    
    // ==========================================
    // DASHBOARD PAGE RENDERING
    // ==========================================
    
    renderDashboard() {
        const subtitle = document.getElementById('dashboardSubtitle');
        
        if (this.contextMode === 'focused' && this.focusedDecision) {
            // DECISION-FOCUSED MODE
            subtitle.textContent = `Analysis for "${this.focusedDecision.title}"`;
            this.renderDashboardFocused();
        } else {
            // GLOBAL MODE
            subtitle.textContent = 'Overview of your decision intelligence';
            this.renderDashboardGlobal();
        }
        
        // Render recent activity (filtered by mode)
        this.renderRecentActivity();
    }
    
    renderDashboardGlobal() {
        // Calculate global stats
        const total = this.decisions.length;
        const atRisk = this.decisions.filter(d => {
            const lifecycle = this.calculateLifecycleState(d);
            return lifecycle === 'at-risk';
        }).length;
        const stale = this.decisions.filter(d => {
            const lifecycle = this.calculateLifecycleState(d);
            return lifecycle === 'stale';
        }).length;
        
        let avgHealth = '--';
        if (total > 0) {
            const totalHealth = this.decisions.reduce((sum, d) => {
                return sum + this.healthEngine.calculate(d).score;
            }, 0);
            avgHealth = Math.round(totalHealth / total);
        }
        
        // Update stat card labels and values
        document.querySelector('.stat-card:nth-child(1) .stat-label').textContent = 'Total Decisions';
        document.querySelector('.stat-card:nth-child(2) .stat-label').textContent = 'At Risk';
        document.querySelector('.stat-card:nth-child(3) .stat-label').textContent = 'Stale';
        document.querySelector('.stat-card:nth-child(4) .stat-label').textContent = 'Avg Health';
        
        document.getElementById('statTotalDecisions').textContent = total;
        document.getElementById('statAtRisk').textContent = atRisk;
        document.getElementById('statStale').textContent = stale;
        document.getElementById('statAvgHealth').textContent = avgHealth;
    }
    
    renderDashboardFocused() {
        const decision = this.focusedDecision;
        const health = this.healthEngine.calculate(decision);
        const assumptions = decision.tree?.getNodesByType?.('assumption') || [];
        
        // Health Score
        document.querySelector('.stat-card:nth-child(1) .stat-label').textContent = 'Health Score';
        document.getElementById('statTotalDecisions').textContent = health.score;
        
        // Assumptions Breakdown
        const validAssumptions = assumptions.filter(a => a.assumptionStatus === 'valid').length;
        const unsureAssumptions = assumptions.filter(a => a.assumptionStatus === 'unsure').length;
        const brokenAssumptions = assumptions.filter(a => a.assumptionStatus === 'broken').length;
        
        document.querySelector('.stat-card:nth-child(2) .stat-label').textContent = 'Valid Assumptions';
        document.getElementById('statAtRisk').textContent = validAssumptions;
        
        // Confidence Level
        const initialConfidence = decision.tree?.root?.confidence || 0;
        const currentConfidence = this.calculateCurrentConfidence(decision);
        
        document.querySelector('.stat-card:nth-child(3) .stat-label').textContent = 'Confidence';
        document.getElementById('statStale').textContent = `${currentConfidence}%`;
        
        // Days Since Review
        const daysSinceReview = this.getDaysSinceReview(decision);
        
        document.querySelector('.stat-card:nth-child(4) .stat-label').textContent = 'Days Since Review';
        document.getElementById('statAvgHealth').textContent = daysSinceReview;
    }
    
    calculateCurrentConfidence(decision) {
        if (!decision.tree?.root) return 0;
        
        const allNodes = [];
        const traverse = (node) => {
            if (!node) return;
            allNodes.push(node);
            if (node.children) {
                node.children.forEach(child => traverse(child));
            }
        };
        traverse(decision.tree.root);
        
        if (allNodes.length === 0) return 0;
        
        const totalConfidence = allNodes.reduce((sum, node) => {
            return sum + (node.confidence || 0);
        }, 0);
        
        return Math.round(totalConfidence / allNodes.length);
    }
    
    getDaysSinceReview(decision) {
        if (!decision.lastReviewedAt) {
            return this.getDaysSinceCreation(decision);
        }
        
        const now = new Date();
        const lastReview = new Date(decision.lastReviewedAt);
        const diffTime = Math.abs(now - lastReview);
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }
    
    getDaysSinceCreation(decision) {
        const now = new Date();
        const created = new Date(decision.createdAt);
        const diffTime = Math.abs(now - created);
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }
    
    renderRecentActivity() {
        const activityList = document.getElementById('recentActivityList');
        
        // Collect timeline events (filtered by mode)
        const allEvents = [];
        const decisionsToShow = this.contextMode === 'focused' && this.focusedDecision 
            ? [this.focusedDecision] 
            : this.decisions;
        
        decisionsToShow.forEach(decision => {
            if (decision.timeline && decision.timeline.length > 0) {
                decision.timeline.forEach(event => {
                    allEvents.push({
                        ...event,
                        decisionTitle: decision.title,
                        decisionId: decision.id
                    });
                });
            }
        });
        
        // Sort by time (most recent first)
        allEvents.sort((a, b) => new Date(b.time) - new Date(a.time));
        
        // Take top 10
        const recentEvents = allEvents.slice(0, 10);
        
        if (recentEvents.length === 0) {
            activityList.innerHTML = '<div class="empty-state-small">No recent activity</div>';
            return;
        }
        
        const icons = {
            created: '🆕',
            reviewed: '✓',
            assumption_change: '🔄',
            confidence_change: '📊',
            node_added: '➕'
        };
        
        activityList.innerHTML = recentEvents.map(event => `
            <div class="activity-item">
                <div class="activity-icon">${icons[event.type] || '•'}</div>
                <div class="activity-content">
                    <div class="activity-decision">${this.escapeHtml(event.decisionTitle)}</div>
                    <div class="activity-message">${this.escapeHtml(event.message)}</div>
                </div>
                <div class="activity-time">${this.formatRelativeDate(new Date(event.time))}</div>
            </div>
        `).join('');
    }
    
    // ==========================================
    // INSIGHTS PAGE RENDERING
    // ==========================================
    
    renderInsightsPage() {
        const title = document.getElementById('insightsTitle');
        const subtitle = document.getElementById('insightsSubtitle');
        
        if (this.contextMode === 'focused' && this.focusedDecision) {
            // DECISION-FOCUSED MODE
            title.textContent = `Insights for "${this.focusedDecision.title}"`;
            subtitle.textContent = 'Decision-specific analytics and recommendations';
        } else {
            // GLOBAL MODE
            title.textContent = 'Insights';
            subtitle.textContent = 'Auto-generated analytics across all decisions';
        }
        
        // Health Distribution
        this.renderHealthDistribution();
        
        // Risk Trends
        this.renderRiskTrends();
        
        // Conflicts
        this.renderConflictsList();
        
        // Assumption Overview
        this.renderAssumptionOverview();
    }
    
    renderHealthDistribution() {
        const container = document.getElementById('healthDistribution');
        
        // Get decisions to analyze based on mode
        const decisionsToAnalyze = this.contextMode === 'focused' && this.focusedDecision
            ? [this.focusedDecision]
            : this.decisions;
        
        if (decisionsToAnalyze.length === 0) {
            container.innerHTML = '<div class="empty-state-small">No decisions yet</div>';
            return;
        }
        
        let healthy = 0, warning = 0, danger = 0;
        
        decisionsToAnalyze.forEach(d => {
            const health = this.healthEngine.calculate(d);
            if (health.score >= 80) healthy++;
            else if (health.score >= 50) warning++;
            else danger++;
        });
        
        const total = decisionsToAnalyze.length;
        const healthyPct = (healthy / total * 100).toFixed(0);
        const warningPct = (warning / total * 100).toFixed(0);
        const dangerPct = (danger / total * 100).toFixed(0);
        
        container.innerHTML = `
            <div class="distribution-bar">
                ${healthy > 0 ? `<div class="distribution-segment healthy" style="width: ${healthyPct}%"></div>` : ''}
                ${warning > 0 ? `<div class="distribution-segment warning" style="width: ${warningPct}%"></div>` : ''}
                ${danger > 0 ? `<div class="distribution-segment danger" style="width: ${dangerPct}%"></div>` : ''}
            </div>
            <div class="distribution-legend">
                <div class="legend-item-insights">
                    <span class="legend-dot-insights" style="background: var(--color-healthy)"></span>
                    <span>Healthy: ${healthy} (${healthyPct}%)</span>
                </div>
                <div class="legend-item-insights">
                    <span class="legend-dot-insights" style="background: var(--color-warning)"></span>
                    <span>Warning: ${warning} (${warningPct}%)</span>
                </div>
                <div class="legend-item-insights">
                    <span class="legend-dot-insights" style="background: var(--color-danger)"></span>
                    <span>Critical: ${danger} (${dangerPct}%)</span>
                </div>
            </div>
        `;
    }
    
    renderRiskTrends() {
        const container = document.getElementById('riskTrends');
        
        // Get decisions to analyze based on mode
        const decisionsToAnalyze = this.contextMode === 'focused' && this.focusedDecision
            ? [this.focusedDecision]
            : this.decisions;
        
        const atRiskCount = decisionsToAnalyze.filter(d => {
            const lifecycle = this.calculateLifecycleState(d);
            return lifecycle === 'at-risk' || lifecycle === 'stale';
        }).length;
        
        const brokenAssumptionsCount = decisionsToAnalyze.reduce((sum, d) => {
            const assumptions = d.tree?.getNodesByType('assumption') || [];
            return sum + assumptions.filter(a => a.assumptionStatus === 'broken').length;
        }, 0);
        
        const label = this.contextMode === 'focused' ? 'This decision needs' : 'decisions need';
        
        container.innerHTML = `
            <div class="insight-card-content">
                <p><strong>${atRiskCount}</strong> ${label} attention</p>
                <p style="margin-top: 8px;"><strong>${brokenAssumptionsCount}</strong> broken assumptions detected</p>
                ${atRiskCount > 0 ? '<p style="margin-top: 12px; color: var(--color-warning);">⚠️ Review recommended</p>' : '<p style="margin-top: 12px; color: var(--color-healthy);">✓ All decisions stable</p>'}
            </div>
        `;
    }
    
    renderConflictsList() {
        const container = document.getElementById('conflictsList');
        
        let conflicts = [];
        
        if (this.contextMode === 'focused' && this.focusedDecision) {
            // FOCUSED MODE: Show internal vendor conflicts
            const internalConflicts = this.healthEngine.detectInternalConflicts(this.focusedDecision);
            conflicts = internalConflicts.map(c => ({
                type: 'internal',
                message: c.message,
                vendor1: c.vendor1,
                vendor2: c.vendor2
            }));
        } else {
            // GLOBAL MODE: Show cross-decision conflicts
            const crossConflicts = this.detectConflicts();
            conflicts = crossConflicts.map(c => ({
                type: 'cross',
                d1: c.d1,
                d2: c.d2
            }));
        }
        
        if (conflicts.length === 0) {
            container.innerHTML = '<div class="insight-card-content">✓ No strategic conflicts detected</div>';
            return;
        }
        
        container.innerHTML = conflicts.map(c => {
            if (c.type === 'internal') {
                return `
                    <div class="conflict-item">
                        ⚡ ${this.escapeHtml(c.message)}<br>
                        <span style="font-size: 11px; color: var(--color-text-muted);">Vendor comparison</span>
                    </div>
                `;
            } else {
                return `
                    <div class="conflict-item">
                        ⚡ "${this.escapeHtml(c.d1)}" vs "${this.escapeHtml(c.d2)}"<br>
                        <span style="font-size: 11px; color: var(--color-text-muted);">Conflicting priorities may impact alignment</span>
                    </div>
                `;
            }
        }).join('');
    }
    
    renderAssumptionOverview() {
        const container = document.getElementById('assumptionOverview');
        
        // Get decisions to analyze based on mode
        const decisionsToAnalyze = this.contextMode === 'focused' && this.focusedDecision
            ? [this.focusedDecision]
            : this.decisions;
        
        let valid = 0, unsure = 0, broken = 0;
        
        decisionsToAnalyze.forEach(d => {
            const assumptions = d.tree?.getNodesByType('assumption') || [];
            valid += assumptions.filter(a => a.assumptionStatus === 'valid').length;
            unsure += assumptions.filter(a => a.assumptionStatus === 'unsure').length;
            broken += assumptions.filter(a => a.assumptionStatus === 'broken').length;
        });
        
        const total = valid + unsure + broken;
        
        if (total === 0) {
            container.innerHTML = '<div class="insight-card-content">No assumptions captured yet</div>';
            return;
        }
        
        container.innerHTML = `
            <div class="insight-card-content">
                <p style="color: var(--color-healthy);">✓ ${valid} valid</p>
                <p style="color: var(--color-warning); margin-top: 4px;">? ${unsure} unsure</p>
                <p style="color: var(--color-danger); margin-top: 4px;">✗ ${broken} broken</p>
            </div>
        `;
    }
    
    // ==========================================
    // TIMELINE PAGE RENDERING
    // ==========================================
    
    renderTimelinePage() {
        const container = document.getElementById('globalTimeline');
        
        // Collect all timeline events from all decisions
        const allEvents = [];
        this.decisions.forEach(decision => {
            if (decision.timeline && decision.timeline.length > 0) {
                decision.timeline.forEach(event => {
                    allEvents.push({
                        ...event,
                        decisionTitle: decision.title,
                        decisionId: decision.id
                    });
                });
            }
        });
        
        // Sort by time (most recent first)
        allEvents.sort((a, b) => new Date(b.time) - new Date(a.time));
        
        if (allEvents.length === 0) {
            container.innerHTML = '<div class="empty-state-small">No activity yet</div>';
            return;
        }
        
        const icons = {
            created: '🆕',
            reviewed: '✓',
            assumption_change: '🔄',
            confidence_change: '📊',
            node_added: '➕'
        };
        
        container.innerHTML = allEvents.map(event => `
            <div class="timeline-item">
                <div class="timeline-item-icon">${icons[event.type] || '•'}</div>
                <div class="timeline-item-content">
                    <div class="timeline-item-header">
                        <span class="timeline-item-decision">${this.escapeHtml(event.decisionTitle)}</span>
                        <span class="timeline-item-type">${event.type.replace('_', ' ')}</span>
                    </div>
                    <div class="timeline-item-message">${this.escapeHtml(event.message)}</div>
                </div>
                <div class="timeline-item-time">${this.formatRelativeDate(new Date(event.time))}</div>
            </div>
        `).join('');
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new DecisionApp();
});
