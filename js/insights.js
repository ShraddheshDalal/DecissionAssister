/**
 * Insights Engine
 * Layer 3: Awareness & Insight Generation
 */

class InsightsEngine {
    constructor(healthEngine) {
        this.healthEngine = healthEngine;
        this.insightHistory = [];
    }

    /**
     * Generate insights for a single decision
     * @param {Object} decision - Decision object
     * @returns {Array} List of insights
     */
    analyzeDecision(decision) {
        const insights = [];
        const health = this.healthEngine.calculate(decision);
        const tree = decision.tree;
        
        if (!tree || !tree.root) return insights;
        
        // Insight: Decision complexity
        const nodeCount = tree.getAllNodes().length;
        if (nodeCount < 3) {
            insights.push({
                type: 'suggestion',
                icon: '💡',
                title: 'Consider More Factors',
                message: 'This decision has few documented factors. Consider adding assumptions or risks for better clarity.',
                priority: 'low'
            });
        }
        
        // Insight: High risk without mitigation
        const risks = tree.getNodesByType('risk');
        const unmitigated = risks.filter(r => !r.mitigated);
        if (unmitigated.length >= 2) {
            insights.push({
                type: 'warning',
                icon: '⚠️',
                title: 'Multiple Unmitigated Risks',
                message: `${unmitigated.length} risks have no mitigation plan. Consider addressing: "${unmitigated[0].label}"`,
                priority: 'high'
            });
        }
        
        // Insight: Assumptions need validation
        const assumptions = tree.getNodesByType('assumption');
        const unvalidated = assumptions.filter(a => a.confidence < 70);
        if (unvalidated.length > 0) {
            insights.push({
                type: 'action',
                icon: '🔍',
                title: 'Validate Assumptions',
                message: `${unvalidated.length} assumption(s) have low confidence. Consider validating them.`,
                priority: 'medium'
            });
        }
        
        // Insight: Confidence distribution
        const confidenceNodes = tree.getNodesByType('confidence');
        if (confidenceNodes.length > 0) {
            const avgConf = confidenceNodes.reduce((s, n) => s + (n.value || 50), 0) / confidenceNodes.length;
            if (avgConf < 40) {
                insights.push({
                    type: 'warning',
                    icon: '📉',
                    title: 'Low Overall Confidence',
                    message: `Average confidence is only ${Math.round(avgConf)}%. Consider gathering more information before finalizing.`,
                    priority: 'high'
                });
            } else if (avgConf > 90) {
                insights.push({
                    type: 'reflection',
                    icon: '🤔',
                    title: 'Very High Confidence',
                    message: 'Your confidence is very high. Have you considered what could prove you wrong?',
                    priority: 'low'
                });
            }
        }
        
        // Insight: Time-based awareness
        if (health.metrics.daysSinceReview > 21) {
            insights.push({
                type: 'reminder',
                icon: '📅',
                title: 'Review Recommended',
                message: `This decision was made ${health.metrics.daysSinceReview} days ago. Time to check if assumptions still hold.`,
                priority: 'medium'
            });
        }
        
        return insights;
    }

    /**
     * Generate cross-decision insights
     * @param {Array} decisions - All decisions
     * @returns {Array} Cross-decision insights
     */
    analyzeCrossDecision(decisions) {
        const insights = [];
        
        if (decisions.length < 2) return insights;
        
        // Detect priority conflicts
        const conflicts = this.healthEngine.detectConflicts(decisions);
        conflicts.forEach(conflict => {
            insights.push({
                type: 'conflict',
                icon: '⚡',
                title: 'Priority Conflict Detected',
                message: conflict.message,
                priority: 'high',
                relatedDecisions: [conflict.decision1, conflict.decision2]
            });
        });
        
        // Overall health summary
        const healthScores = decisions.map(d => this.healthEngine.calculate(d).score);
        const avgHealth = healthScores.reduce((a, b) => a + b, 0) / healthScores.length;
        const lowHealthCount = healthScores.filter(s => s < 50).length;
        
        if (lowHealthCount > decisions.length / 2) {
            insights.push({
                type: 'warning',
                icon: '🚨',
                title: 'Multiple Decisions Need Attention',
                message: `${lowHealthCount} out of ${decisions.length} decisions have health scores below 50.`,
                priority: 'high'
            });
        }
        
        // Pattern detection: Many unmitigated risks across decisions
        let totalUnmitigatedRisks = 0;
        decisions.forEach(d => {
            const risks = d.tree?.getNodesByType('risk') || [];
            totalUnmitigatedRisks += risks.filter(r => !r.mitigated).length;
        });
        
        if (totalUnmitigatedRisks > 5) {
            insights.push({
                type: 'pattern',
                icon: '📊',
                title: 'Risk Management Pattern',
                message: `You have ${totalUnmitigatedRisks} unmitigated risks across all decisions. Consider a dedicated risk review session.`,
                priority: 'medium'
            });
        }
        
        return insights;
    }

    /**
     * Generate decision completion summary
     * @param {Object} decision - Completed decision
     * @returns {Object} Summary object
     */
    generateCompletionSummary(decision) {
        const tree = decision.tree;
        const health = this.healthEngine.calculate(decision);
        
        const summary = {
            title: decision.title,
            completedAt: new Date().toISOString(),
            health: health.score,
            healthStatus: health.status,
            metrics: {
                optionsConsidered: tree?.getNodesByType('option').length || 0,
                prioritiesSet: tree?.getNodesByType('priority').length || 0,
                assumptionsMade: tree?.getNodesByType('assumption').length || 0,
                risksIdentified: tree?.getNodesByType('risk').length || 0
            },
            keyPoints: []
        };
        
        // Extract key points from tree
        const priorities = tree?.getNodesByType('priority') || [];
        if (priorities.length > 0) {
            summary.keyPoints.push(`Primary focus: ${priorities[0].label}`);
        }
        
        const confidenceNodes = tree?.getNodesByType('confidence') || [];
        if (confidenceNodes.length > 0) {
            const conf = confidenceNodes[0].value || 50;
            summary.keyPoints.push(`Confidence level: ${conf * 10}%`);
        }
        
        const risks = tree?.getNodesByType('risk') || [];
        if (risks.length > 0) {
            summary.keyPoints.push(`Key risk: ${risks[0].label}`);
        }
        
        return summary;
    }

    /**
     * Show toast notification for an insight
     * @param {Object} insight - Insight to display
     */
    showInsightToast(insight) {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        
        const toast = document.createElement('div');
        toast.className = `toast ${insight.priority === 'high' ? 'warning' : ''}`;
        toast.innerHTML = `
            <span class="toast-icon">${insight.icon}</span>
            <div class="toast-content">
                <strong>${insight.title}</strong>
                <p class="toast-message">${insight.message}</p>
            </div>
        `;
        
        container.appendChild(toast);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, 5000);
    }
}

// Export for use in other modules
window.InsightsEngine = InsightsEngine;
