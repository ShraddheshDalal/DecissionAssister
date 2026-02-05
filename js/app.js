/**
 * Decision Intelligence System - Main Application Controller
 * Updated for multi-vendor branching with AI recommendations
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
        
        // Window resize
        window.addEventListener('resize', () => {
            if (this.activeDecision?.tree) {
                this.renderTree();
            }
        });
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
        
        const decision = {
            id: 'decision-' + Date.now(),
            title: 'New Decision',
            category: 'vendor',
            createdAt: new Date().toISOString(),
            tree: new DecisionTree('decision-' + Date.now()),
            health: {
                score: 100,
                lastReview: new Date().toISOString(),
                alerts: []
            }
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
        
        // Update UI
        this.elements.currentDecisionTitle.textContent = decision.title;
        this.elements.emptyState.classList.add('hidden');
        
        // Update health badge
        this.updateHealthBadge();
        
        // Render tree
        this.renderTree();
        
        // Update decision list selection
        document.querySelectorAll('.decision-card').forEach(card => {
            card.classList.toggle('active', card.dataset.id === decision.id);
        });
    }

    renderDecisionList() {
        let filtered = this.decisions;
        
        if (this.activeSegment !== 'all') {
            filtered = this.decisions.filter(d => d.category === this.activeSegment);
        }
        
        this.elements.decisionList.innerHTML = filtered.map(decision => {
            const health = this.healthEngine.calculate(decision);
            const healthClass = this.healthEngine.getHealthClass(health.score);
            const isActive = this.activeDecision?.id === decision.id;
            
            return `
                <div class="decision-card ${healthClass} ${isActive ? 'active' : ''}" 
                     data-id="${decision.id}">
                    <div class="decision-card-title">${this.escapeHtml(decision.title)}</div>
                    <div class="decision-card-meta">
                        <span class="decision-card-score">
                            <span class="health-dot ${healthClass}"></span>
                            ${health.score}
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
                    
                    // If decision is complete, show summary in chat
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
        
        // Center view after initial render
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

    // Chat functionality
    sendMessage() {
        const input = this.elements.chatInput;
        const message = input.value.trim();
        
        if (!message) return;
        
        // Add user message
        this.addChatMessage({
            type: 'user',
            content: message
        });
        
        // Clear input
        input.value = '';
        this.updateSendButton();
        
        // Process with copilot
        if (this.copilot.isActive) {
            const response = this.copilot.processAnswer(message);
            
            if (response) {
                setTimeout(() => {
                    // Show confirmation
                    const confirmation = this.copilot.getConfirmationMessage(response);
                    this.addChatMessage(confirmation);
                    
                    // Update title if goal was set
                    if (this.copilot.responses?.goal && this.activeDecision) {
                        this.activeDecision.title = this.copilot.responses.goal;
                        this.elements.currentDecisionTitle.textContent = this.copilot.responses.goal;
                        this.renderDecisionList();
                    }
                    
                    // If complete, show recommendation
                    if (response.type === 'recommendation') {
                        setTimeout(() => {
                            this.renderRecommendation(response.content);
                            this.renderTree();
                            this.saveToStorage();
                        }, 400);
                    } else {
                        // Show next question
                        setTimeout(() => {
                            const nextQ = this.copilot.getQuestionMessage();
                            if (nextQ) {
                                this.addChatMessage(nextQ);
                            }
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
        
        // Clear quick replies
        this.elements.quickReplies.innerHTML = '';
    }

    addChatMessage(message) {
        if (!message) return;
        
        const container = this.elements.chatMessages;
        const div = document.createElement('div');
        div.className = `message ${message.type}`;
        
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
        
        // Update quick replies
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
        
        // Bind click events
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
        const insights = this.insightsEngine.analyzeDecision(decision);
        
        this.addChatMessage({
            type: 'ai',
            content: `Reviewing "${decision.title}". Health score: ${health.score}/100.`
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
        // Node was added to tree, trigger re-render
        this.renderTree();
        this.updateHealthBadge();
        
        // Show insight toast for risks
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

    // Storage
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

    // Utilities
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
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new DecisionApp();
});
