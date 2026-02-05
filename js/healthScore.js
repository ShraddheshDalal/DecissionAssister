/**
 * Health Score Engine
 * Layer 2: Decision Health & Drift Tracking
 */

class HealthScoreEngine {
    constructor() {
        // Penalty weights (transparent scoring rules)
        this.penalties = {
            invalidAssumption: 15,    // Each invalid assumption
            lowConfidence: 20,        // Confidence < 50%
            noReviewLongTerm: 25,     // No review > 30 days
            conflictPenalty: 10,      // Conflicts with another decision
            timeDecayRate: 0.5        // Points per day since last review
        };
        
        this.thresholds = {
            healthy: 80,
            warning: 50
        };
    }

    /**
     * Calculate health score for a decision
     * @param {Object} decision - Decision object with tree, assumptions, risks, health metadata
     * @returns {Object} Health analysis result
     */
    calculate(decision) {
        let score = 100;
        const penalties = [];
        const alerts = [];
        
        // 1. Assumption validity check (using assumptionStatus)
        const assumptions = decision.tree?.getNodesByType('assumption') || [];
        
        // Count by status
        const brokenAssumptions = assumptions.filter(a => a.assumptionStatus === 'broken');
        const unsureAssumptions = assumptions.filter(a => a.assumptionStatus === 'unsure');
        const invalidAssumptions = assumptions.filter(a => !a.valid); // Legacy support
        
        // Broken assumptions: -25 each (severe penalty)
        if (brokenAssumptions.length > 0) {
            const penalty = brokenAssumptions.length * 25;
            score -= penalty;
            penalties.push({
                type: 'assumption_broken',
                amount: penalty,
                reason: `${brokenAssumptions.length} assumption(s) marked as BROKEN`
            });
            alerts.push({
                type: 'danger',
                message: `⚠️ DRIFT ALERT: ${brokenAssumptions.length} assumption(s) broken!`,
                nodes: brokenAssumptions.map(a => a.id),
                isDriftAlert: true
            });
        }
        
        // Unsure assumptions: -10 each (moderate penalty)
        if (unsureAssumptions.length > 0) {
            const penalty = unsureAssumptions.length * 10;
            score -= penalty;
            penalties.push({
                type: 'assumption_unsure',
                amount: penalty,
                reason: `${unsureAssumptions.length} assumption(s) marked as UNSURE`
            });
            alerts.push({
                type: 'warning',
                message: `${unsureAssumptions.length} assumption(s) need verification`,
                nodes: unsureAssumptions.map(a => a.id)
            });
        }
        
        // Legacy invalid check
        if (invalidAssumptions.length > 0 && invalidAssumptions.length !== brokenAssumptions.length) {
            const penalty = invalidAssumptions.length * this.penalties.invalidAssumption;
            score -= penalty;
            penalties.push({
                type: 'assumption',
                amount: penalty,
                reason: `${invalidAssumptions.length} assumption(s) marked as invalid`
            });
        }
        
        // 2. Confidence check
        const confidenceNodes = decision.tree?.getNodesByType('confidence') || [];
        const avgConfidence = confidenceNodes.length > 0
            ? confidenceNodes.reduce((sum, n) => sum + (n.value || 50), 0) / confidenceNodes.length
            : 100;
        
        if (avgConfidence < 50) {
            score -= this.penalties.lowConfidence;
            penalties.push({
                type: 'confidence',
                amount: this.penalties.lowConfidence,
                reason: `Average confidence is ${Math.round(avgConfidence)}% (below 50%)`
            });
        }
        
        // 3. Time since last review
        const lastReview = decision.health?.lastReview 
            ? new Date(decision.health.lastReview) 
            : new Date(decision.createdAt);
        const daysSinceReview = Math.floor((Date.now() - lastReview.getTime()) / (1000 * 60 * 60 * 24));
        
        if (daysSinceReview > 30) {
            score -= this.penalties.noReviewLongTerm;
            penalties.push({
                type: 'review',
                amount: this.penalties.noReviewLongTerm,
                reason: `No review for ${daysSinceReview} days`
            });
            alerts.push({
                type: 'warning',
                message: `Decision hasn't been reviewed in ${daysSinceReview} days`
            });
        } else if (daysSinceReview > 7) {
            const decay = daysSinceReview * this.penalties.timeDecayRate;
            score -= decay;
            penalties.push({
                type: 'decay',
                amount: decay,
                reason: `Time decay: ${daysSinceReview} days since review`
            });
        }
        
        // 4. Unmitigated risks
        const risks = decision.tree?.getNodesByType('risk') || [];
        const unmitigatedRisks = risks.filter(r => !r.mitigated);
        if (unmitigatedRisks.length > 0) {
            const riskPenalty = Math.min(unmitigatedRisks.length * 5, 15);
            score -= riskPenalty;
            penalties.push({
                type: 'risk',
                amount: riskPenalty,
                reason: `${unmitigatedRisks.length} unmitigated risk(s)`
            });
            if (unmitigatedRisks.length >= 2) {
                alerts.push({
                    type: 'danger',
                    message: 'Multiple unmitigated risks detected'
                });
            }
        }
        
        // Ensure score is within bounds
        score = Math.max(0, Math.min(100, Math.round(score)));
        
        // Determine health status
        let status = 'healthy';
        if (score < this.thresholds.warning) {
            status = 'danger';
        } else if (score < this.thresholds.healthy) {
            status = 'warning';
        }
        
        return {
            score,
            status,
            penalties,
            alerts,
            metrics: {
                assumptionsTotal: assumptions.length,
                assumptionsValid: assumptions.length - invalidAssumptions.length,
                avgConfidence: Math.round(avgConfidence),
                risksTotal: risks.length,
                risksMitigated: risks.length - unmitigatedRisks.length,
                daysSinceReview
            }
        };
    }

    /**
     * Check for conflicts between decisions
     * @param {Array} decisions - List of all decisions
     * @returns {Array} List of conflicts
     */
    detectConflicts(decisions) {
        const conflicts = [];
        
        // Simple conflict detection based on priorities and assumptions
        for (let i = 0; i < decisions.length; i++) {
            for (let j = i + 1; j < decisions.length; j++) {
                const d1 = decisions[i];
                const d2 = decisions[j];
                
                // Check for conflicting priorities
                const p1 = d1.tree?.getNodesByType('priority') || [];
                const p2 = d2.tree?.getNodesByType('priority') || [];
                
                const p1Values = p1.map(p => p.value?.toLowerCase());
                const p2Values = p2.map(p => p.value?.toLowerCase());
                
                // If one prioritizes cost and another prioritizes quality, potential conflict
                if ((p1Values.includes('cost') && p2Values.includes('quality')) ||
                    (p1Values.includes('speed') && p2Values.includes('reliability'))) {
                    conflicts.push({
                        decision1: d1.id,
                        decision2: d2.id,
                        type: 'priority_conflict',
                        message: `"${d1.title}" and "${d2.title}" have conflicting priorities`
                    });
                }
            }
        }
        
        return conflicts;
    }

    /**
     * Generate reflective prompts based on decision state
     * @param {Object} decision - Decision object
     * @returns {Array} List of reflection prompts
     */
    generateReflections(decision) {
        const prompts = [];
        const health = this.calculate(decision);
        
        if (health.status === 'danger') {
            prompts.push({
                type: 'critical',
                message: "This decision shows significant health issues. Would you like to review the assumptions that may have changed?"
            });
        }
        
        if (health.metrics.daysSinceReview > 14) {
            prompts.push({
                type: 'review',
                message: `It's been ${health.metrics.daysSinceReview} days since this decision was reviewed. Has anything changed?`
            });
        }
        
        const confidenceNodes = decision.tree?.getNodesByType('confidence') || [];
        const lowConfidence = confidenceNodes.filter(n => (n.value || 50) < 50);
        if (lowConfidence.length > 0) {
            prompts.push({
                type: 'confidence',
                message: "Your confidence was low when making this decision. Have you gathered more information since then?"
            });
        }
        
        const risks = decision.tree?.getNodesByType('risk') || [];
        if (risks.length > 0 && risks.every(r => !r.mitigated)) {
            prompts.push({
                type: 'risk',
                message: "None of the identified risks have been mitigated. Is this still acceptable?"
            });
        }
        
        return prompts;
    }

    /**
     * Get color class for a health score
     */
    getHealthClass(score) {
        if (score >= this.thresholds.healthy) return 'healthy';
        if (score >= this.thresholds.warning) return 'warning';
        return 'danger';
    }
}

// Export for use in other modules
window.HealthScoreEngine = HealthScoreEngine;
