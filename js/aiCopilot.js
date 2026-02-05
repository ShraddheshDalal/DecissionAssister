/**
 * AI Copilot Engine - Multi-Vendor Branching Version
 * Creates separate branches for each vendor and provides AI recommendation
 */

class AICopilot {
    constructor(onNodeCreated, onTreeUpdate) {
        this.onNodeCreated = onNodeCreated;
        this.onTreeUpdate = onTreeUpdate;
        this.currentDecision = null;
        this.currentPhase = 'intro'; // intro, vendors, vendor_details, summary
        this.vendorCount = 0;
        this.currentVendorIndex = 0;
        this.vendorNames = [];
        this.vendorData = [];
        this.isActive = false;
        this.currentQuestionIndex = 0;
        this.responses = {};
        
        // Questions for each vendor
        this.vendorQuestions = [
            {
                id: 'name',
                question: (i) => `What's the name of vendor ${i + 1}?`,
                context: 'Enter the vendor or company name',
                quickReplies: []
            },
            {
                id: 'cost',
                question: (i, name) => `What's the estimated cost for ${name}?`,
                context: 'Annual or project cost',
                quickReplies: ['Under $10k', '$10k-50k', '$50k-100k', 'Over $100k']
            },
            {
                id: 'quality',
                question: (i, name) => `How would you rate ${name}'s quality? (1-10)`,
                context: 'Based on reviews, demos, or past experience',
                quickReplies: ['3', '5', '7', '9']
            },
            {
                id: 'speed',
                question: (i, name) => `How fast can ${name} deliver?`,
                context: 'Implementation or delivery timeline',
                quickReplies: ['1-2 weeks', '1 month', '2-3 months', '6+ months']
            },
            {
                id: 'risk',
                question: (i, name) => `What's the main risk with ${name}?`,
                context: 'What could go wrong?',
                quickReplies: ['Vendor lock-in', 'Cost overruns', 'Quality issues', 'Support concerns']
            }
        ];
    }

    startDecision(decision) {
        this.currentDecision = decision;
        this.currentPhase = 'intro';
        this.vendorCount = 0;
        this.currentVendorIndex = 0;
        this.vendorNames = [];
        this.vendorData = [];
        this.isActive = true;
        this.currentQuestionIndex = 0;
        this.responses = {};
        
        return {
            type: 'ai',
            content: "Let's evaluate your vendor options together. I'll help you compare them and make a data-driven recommendation.",
            isWelcome: true
        };
    }

    getQuestionMessage() {
        if (this.currentPhase === 'intro') {
            return {
                type: 'ai',
                content: "What decision are you making today?",
                context: "Describe the goal briefly",
                quickReplies: ['Selecting cloud vendor', 'Choosing software tool', 'Picking service provider']
            };
        }
        
        if (this.currentPhase === 'vendor_count') {
            return {
                type: 'ai',
                content: "How many vendors are you considering?",
                context: "I'll ask about each one separately",
                quickReplies: ['2', '3', '4', '5']
            };
        }
        
        if (this.currentPhase === 'vendor_details') {
            const q = this.vendorQuestions[this.currentQuestionIndex];
            const vendorName = this.vendorNames[this.currentVendorIndex] || `Vendor ${this.currentVendorIndex + 1}`;
            
            return {
                type: 'ai',
                content: q.question(this.currentVendorIndex, vendorName),
                context: q.context,
                quickReplies: q.quickReplies,
                progress: {
                    vendor: this.currentVendorIndex + 1,
                    totalVendors: this.vendorCount,
                    question: this.currentQuestionIndex + 1,
                    totalQuestions: this.vendorQuestions.length
                }
            };
        }
        
        if (this.currentPhase === 'priority') {
            return {
                type: 'ai',
                content: "What matters most to you in this decision?",
                context: "This will weight my recommendation",
                quickReplies: ['Cost', 'Quality', 'Speed', 'Low Risk']
            };
        }
        
        return null;
    }

    processAnswer(answer) {
        if (this.currentPhase === 'intro') {
            // Create goal node
            const node = new DecisionNode(generateId(), 'goal', answer, answer);
            this.currentDecision.tree.addNode(null, node);
            this.responses.goal = answer;
            this.currentDecision.title = answer;
            
            if (this.onNodeCreated) this.onNodeCreated(node, this.currentDecision);
            
            this.currentPhase = 'vendor_count';
            return { type: 'confirmation', content: '✓ Got it. Let\'s look at your options.' };
        }
        
        if (this.currentPhase === 'vendor_count') {
            this.vendorCount = parseInt(answer) || 2;
            this.vendorCount = Math.min(Math.max(this.vendorCount, 2), 5);
            
            // Create options node - this will be the parent for all vendor branches
            const node = new DecisionNode(generateId(), 'option', `Comparing ${this.vendorCount} vendors`, this.vendorCount);
            this.currentDecision.tree.addNode(this.currentDecision.tree.root.id, node);
            this.comparisonNodeId = node.id; // Store for adding vendors as children
            
            if (this.onNodeCreated) this.onNodeCreated(node, this.currentDecision);
            
            this.currentPhase = 'vendor_details';
            this.currentVendorIndex = 0;
            this.currentQuestionIndex = 0;
            this.vendorData = Array(this.vendorCount).fill(null).map(() => ({}));
            
            return { 
                type: 'confirmation', 
                content: `✓ Great! I'll ask ${this.vendorQuestions.length} questions about each of the ${this.vendorCount} vendors.`
            };
        }
        
        if (this.currentPhase === 'vendor_details') {
            const q = this.vendorQuestions[this.currentQuestionIndex];
            
            // Store answer
            this.vendorData[this.currentVendorIndex][q.id] = answer;
            
            // If this is the name question, store it
            if (q.id === 'name') {
                this.vendorNames[this.currentVendorIndex] = answer;
                
                // Create vendor branch node as child of the comparison node
                const node = new DecisionNode(
                    generateId(), 
                    'option', 
                    answer, 
                    answer
                );
                // Add as child of comparison node (not root) for horizontal branching
                this.currentDecision.tree.addNode(this.comparisonNodeId, node);
                this.vendorData[this.currentVendorIndex].nodeId = node.id;
                
                if (this.onNodeCreated) this.onNodeCreated(node, this.currentDecision);
            } else {
                // Create detail node under this vendor
                const parentId = this.vendorData[this.currentVendorIndex].nodeId || this.currentDecision.tree.root.id;
                const nodeType = q.id === 'risk' ? 'risk' : (q.id === 'quality' ? 'confidence' : 'assumption');
                
                const node = new DecisionNode(
                    generateId(),
                    nodeType,
                    `${this.vendorNames[this.currentVendorIndex]}: ${q.id} = ${answer}`,
                    answer
                );
                
                if (q.id === 'quality') {
                    node.confidence = parseInt(answer) * 10 || 50;
                }
                
                this.currentDecision.tree.addNode(parentId, node);
                if (this.onNodeCreated) this.onNodeCreated(node, this.currentDecision);
            }
            
            // Move to next question or vendor
            this.currentQuestionIndex++;
            
            if (this.currentQuestionIndex >= this.vendorQuestions.length) {
                this.currentQuestionIndex = 0;
                this.currentVendorIndex++;
                
                if (this.currentVendorIndex >= this.vendorCount) {
                    this.currentPhase = 'priority';
                    return {
                        type: 'confirmation',
                        content: `✓ All ${this.vendorCount} vendors captured! One more question...`
                    };
                } else {
                    return {
                        type: 'confirmation',
                        content: `✓ Done with ${this.vendorNames[this.currentVendorIndex - 1]}. Now let's look at vendor ${this.currentVendorIndex + 1}.`
                    };
                }
            }
            
            return { type: 'confirmation', content: '✓ Noted.' };
        }
        
        if (this.currentPhase === 'priority') {
            this.responses.priority = answer.toLowerCase();
            
            // Create priority node
            const node = new DecisionNode(generateId(), 'priority', `Priority: ${answer}`, answer);
            this.currentDecision.tree.addNode(this.currentDecision.tree.root.id, node);
            if (this.onNodeCreated) this.onNodeCreated(node, this.currentDecision);
            
            this.currentPhase = 'complete';
            this.isActive = false;
            
            // Generate recommendation
            const recommendation = this.generateRecommendation();
            
            return {
                type: 'recommendation',
                content: recommendation
            };
        }
        
        return null;
    }

    generateRecommendation() {
        const priority = this.responses.priority || 'quality';
        
        // Score each vendor
        const scores = this.vendorData.map((vendor, i) => {
            let score = 50;
            const name = this.vendorNames[i];
            
            // Cost scoring
            const costMap = { 'under $10k': 90, '$10k-50k': 70, '$50k-100k': 50, 'over $100k': 30 };
            const costScore = costMap[vendor.cost?.toLowerCase()] || 50;
            
            // Quality scoring
            const qualityScore = (parseInt(vendor.quality) || 5) * 10;
            
            // Speed scoring
            const speedMap = { '1-2 weeks': 90, '1 month': 70, '2-3 months': 50, '6+ months': 30 };
            const speedScore = speedMap[vendor.speed?.toLowerCase()] || 50;
            
            // Risk scoring (lower risk = higher score)
            const riskMap = { 'vendor lock-in': 40, 'cost overruns': 50, 'quality issues': 30, 'support concerns': 60 };
            const riskScore = riskMap[vendor.risk?.toLowerCase()] || 50;
            
            // Weight by priority
            if (priority === 'cost') {
                score = costScore * 0.5 + qualityScore * 0.2 + speedScore * 0.15 + riskScore * 0.15;
            } else if (priority === 'quality') {
                score = qualityScore * 0.5 + costScore * 0.2 + speedScore * 0.15 + riskScore * 0.15;
            } else if (priority === 'speed') {
                score = speedScore * 0.5 + qualityScore * 0.2 + costScore * 0.15 + riskScore * 0.15;
            } else {
                score = riskScore * 0.4 + qualityScore * 0.25 + costScore * 0.2 + speedScore * 0.15;
            }
            
            return { name, score: Math.round(score), vendor, index: i };
        });
        
        // Sort by score
        scores.sort((a, b) => b.score - a.score);
        const winner = scores[0];
        const runnerUp = scores[1];
        
        // Generate consequences
        const consequences = this.generateConsequences(winner);
        
        return {
            winner: winner.name,
            winnerScore: winner.score,
            runnerUp: runnerUp?.name,
            runnerUpScore: runnerUp?.score,
            scores: scores,
            reasoning: this.generateReasoning(winner, priority),
            consequences: consequences,
            risks: winner.vendor.risk
        };
    }

    generateReasoning(winner, priority) {
        const reasons = [];
        
        if (priority === 'cost') {
            reasons.push(`${winner.name} offers the best value with ${winner.vendor.cost} pricing.`);
        } else if (priority === 'quality') {
            reasons.push(`${winner.name} scored ${winner.vendor.quality}/10 on quality, meeting your standards.`);
        } else if (priority === 'speed') {
            reasons.push(`${winner.name} can deliver in ${winner.vendor.speed}, the fastest option.`);
        } else {
            reasons.push(`${winner.name} presents manageable risk: "${winner.vendor.risk}".`);
        }
        
        reasons.push(`Overall score: ${winner.score}/100 based on your ${priority} priority.`);
        
        return reasons;
    }

    generateConsequences(winner) {
        const vendor = winner.vendor;
        const consequences = {
            positive: [],
            negative: [],
            longTerm: []
        };
        
        // Positive consequences
        const qualityNum = parseInt(vendor.quality) || 5;
        if (qualityNum >= 7) {
            consequences.positive.push('High quality product/service should reduce support needs');
        }
        if (vendor.cost?.toLowerCase().includes('under') || vendor.cost?.toLowerCase().includes('10k-50k')) {
            consequences.positive.push('Budget-friendly choice leaves room for expansion');
        }
        if (vendor.speed?.includes('week') || vendor.speed?.includes('1 month')) {
            consequences.positive.push('Fast delivery means quicker time-to-value');
        }
        
        // Negative consequences based on risk
        const risk = vendor.risk?.toLowerCase() || '';
        if (risk.includes('lock-in')) {
            consequences.negative.push('May face challenges if you need to switch vendors later');
            consequences.longTerm.push('Plan an exit strategy and data portability approach');
        }
        if (risk.includes('cost')) {
            consequences.negative.push('Budget may need buffer for unexpected expenses');
            consequences.longTerm.push('Set up cost monitoring and alerts');
        }
        if (risk.includes('quality')) {
            consequences.negative.push('May require more oversight during implementation');
            consequences.longTerm.push('Build in quality checkpoints and acceptance criteria');
        }
        if (risk.includes('support')) {
            consequences.negative.push('Response times may be slower than expected');
            consequences.longTerm.push('Consider backup support options or escalation paths');
        }
        
        // General long-term
        consequences.longTerm.push('Review this decision in 90 days to validate assumptions');
        
        return consequences;
    }

    getConfirmationMessage(response) {
        if (response.type === 'recommendation') {
            return this.formatRecommendation(response.content);
        }
        return {
            type: 'ai',
            subtype: 'confirmation',
            content: response.content
        };
    }

    formatRecommendation(rec) {
        return {
            type: 'ai',
            subtype: 'recommendation',
            isComplete: true,
            recommendation: rec
        };
    }

    isComplete() {
        return this.currentPhase === 'complete';
    }

    reset() {
        this.currentDecision = null;
        this.currentPhase = 'intro';
        this.vendorCount = 0;
        this.currentVendorIndex = 0;
        this.vendorNames = [];
        this.vendorData = [];
        this.isActive = false;
        this.currentQuestionIndex = 0;
        this.responses = {};
    }
}

window.AICopilot = AICopilot;
