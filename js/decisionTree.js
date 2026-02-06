/**
 * Decision Tree Engine - With Assumption Validation
 * Supports status toggle for assumptions: valid/unsure/broken
 */

class DecisionNode {
    constructor(id, type, label, value = null, confidence = 100) {
        this.id = id;
        this.type = type;
        this.label = label;
        this.value = value;
        this.confidence = confidence;
        this.children = [];
        this.parent = null;
        this.metadata = { 
            createdAt: new Date().toISOString(), 
            questionId: null,
            lastUpdated: new Date().toISOString()
        };
        this.valid = true;
        this.mitigated = false;
        
        // Assumption validation status: 'valid', 'unsure', 'broken'
        this.assumptionStatus = 'valid';
    }

    addChild(node) {
        node.parent = this;
        this.children.push(node);
        return node;
    }
    
    // Toggle assumption status
    toggleAssumptionStatus() {
        if (this.type !== 'assumption') return;
        
        const states = ['valid', 'unsure', 'broken'];
        const currentIndex = states.indexOf(this.assumptionStatus);
        this.assumptionStatus = states[(currentIndex + 1) % states.length];
        this.metadata.lastUpdated = new Date().toISOString();
        
        // Dispatch event for health recalculation
        document.dispatchEvent(new CustomEvent('assumptionStatusChanged', { 
            detail: { node: this, status: this.assumptionStatus } 
        }));
        
        return this.assumptionStatus;
    }

    toJSON() {
        return {
            id: this.id, type: this.type, label: this.label, value: this.value,
            confidence: this.confidence, children: this.children.map(c => c.toJSON()),
            metadata: this.metadata, valid: this.valid, mitigated: this.mitigated,
            assumptionStatus: this.assumptionStatus
        };
    }

    static fromJSON(data, parent = null) {
        const node = new DecisionNode(data.id, data.type, data.label, data.value, data.confidence);
        node.metadata = data.metadata || {};
        node.valid = data.valid !== undefined ? data.valid : true;
        node.mitigated = data.mitigated || false;
        node.parent = parent;
        node.assumptionStatus = data.assumptionStatus || 'valid';
        node.children = (data.children || []).map(c => DecisionNode.fromJSON(c, node));
        return node;
    }
}

class DecisionTree {
    constructor(decisionId) {
        this.decisionId = decisionId;
        this.root = null;
        this.nodeMap = new Map();
        this.svgGroup = null;
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
    }

    addNode(parentId, node) {
        this.nodeMap.set(node.id, node);
        
        if (!parentId || !this.root) {
            this.root = node;
        } else {
            const parent = this.nodeMap.get(parentId);
            if (parent) {
                parent.addChild(node);
            }
        }
        return node;
    }

    getNode(nodeId) { return this.nodeMap.get(nodeId); }
    getAllNodes() { return Array.from(this.nodeMap.values()); }
    getNodesByType(type) { return this.getAllNodes().filter(n => n.type === type); }

    render(svgGroup) {
        this.svgGroup = svgGroup;
        svgGroup.innerHTML = '';
        
        if (!this.root) return;
        
        const boxW = 150; // Reduced from 180 for less congestion
        const boxH = 40;  // Reduced from 45 for less congestion
        const vGap = 70; // Increased from 42 for better spacing and readability
        const hGap = 50; // Increased from 30 for better horizontal spacing
        
        // Base colors
        const colors = {
            goal: '#6366f1', option: '#3b82f6', priority: '#8b5cf6',
            assumption: '#f59e0b', confidence: '#10b981', risk: '#ef4444'
        };
        
        // Assumption status colors
        const assumptionColors = {
            valid: '#10b981',    // Green
            unsure: '#f59e0b',   // Amber
            broken: '#ef4444'   // Red
        };
        
        // Calculate positions for all nodes
        const positions = new Map();
        
        const layoutNode = (node, x, y, depth) => {
            positions.set(node.id, { x, y, node });
            
            if (node.children.length === 0) return;
            
            const isVendorBranch = node.type === 'option' && 
                node.children.length > 1 && 
                node.children[0].type === 'option';
            
            if (isVendorBranch) {
                const totalWidth = node.children.length * (boxW + hGap) - hGap;
                let startX = x - totalWidth / 2 + boxW / 2;
                
                node.children.forEach((child, i) => {
                    const childX = startX + i * (boxW + hGap);
                    layoutNode(child, childX, y + boxH + vGap, depth + 1);
                });
            } else {
                let childY = y + boxH + vGap;
                node.children.forEach(child => {
                    layoutNode(child, x, childY, depth + 1);
                    const subtreeHeight = getSubtreeHeight(child, boxH, vGap);
                    childY += subtreeHeight;
                });
            }
        };
        
        const getSubtreeHeight = (node, boxH, vGap) => {
            if (node.children.length === 0) return boxH + vGap;
            
            const isHorizontal = node.children.length > 1 && 
                node.children[0].type === 'option' && node.type === 'option';
            
            if (isHorizontal) {
                let maxHeight = 0;
                node.children.forEach(child => {
                    const h = getSubtreeHeight(child, boxH, vGap);
                    if (h > maxHeight) maxHeight = h;
                });
                return boxH + vGap + maxHeight;
            } else {
                let totalHeight = boxH + vGap;
                node.children.forEach(child => {
                    totalHeight += getSubtreeHeight(child, boxH, vGap);
                });
                return totalHeight;
            }
        };
        
        const canvasWidth = 800;
        layoutNode(this.root, canvasWidth / 2, 40, 0);
        
        // Draw edges first
        positions.forEach(({ x, y, node }) => {
            node.children.forEach(child => {
                const childPos = positions.get(child.id);
                if (childPos) {
                    this._renderEdge(svgGroup, x, y + boxH, childPos.x, childPos.y);
                }
            });
        });
        
        // Draw nodes
        positions.forEach(({ x, y, node }) => {
            const color = node.type === 'assumption' 
                ? assumptionColors[node.assumptionStatus] 
                : colors[node.type];
            this._renderBox(svgGroup, node, x - boxW/2, y, boxW, boxH, color);
        });
    }

    _renderEdge(group, x1, y1, x2, y2) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        
        if (Math.abs(x1 - x2) < 5) {
            path.setAttribute('d', `M ${x1} ${y1} L ${x2} ${y2}`);
        } else {
            const midY = y1 + (y2 - y1) / 2;
            path.setAttribute('d', `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`);
        }
        
        path.setAttribute('stroke', '#6366f1');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke-opacity', '0.6');
        group.appendChild(path);
        
        // Arrow
        const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        arrow.setAttribute('points', `${x2},${y2} ${x2-5},${y2-7} ${x2+5},${y2-7}`);
        arrow.setAttribute('fill', '#6366f1');
        arrow.setAttribute('fill-opacity', '0.6');
        group.appendChild(arrow);
    }

    _renderBox(group, node, x, y, w, h, color) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'tree-node');
        g.setAttribute('data-node-id', node.id);
        g.style.cursor = node.type === 'assumption' ? 'pointer' : 'default';
        
        // Box
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', w);
        rect.setAttribute('height', h);
        rect.setAttribute('rx', '8');
        rect.setAttribute('fill', color);
        g.appendChild(rect);
        
        // Type label with status for assumptions
        const typeText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        typeText.setAttribute('x', x + 8);
        typeText.setAttribute('y', y + 14);
        typeText.setAttribute('fill', 'rgba(255,255,255,0.8)');
        typeText.setAttribute('font-size', '9');
        typeText.setAttribute('font-weight', '600');
        
        if (node.type === 'assumption') {
            const statusIcon = { valid: '✓', unsure: '?', broken: '✗' }[node.assumptionStatus];
            typeText.textContent = `${node.type.toUpperCase()} ${statusIcon}`;
        } else {
            typeText.textContent = node.type.toUpperCase();
        }
        g.appendChild(typeText);
        
        // Click hint for assumptions
        if (node.type === 'assumption') {
            const hint = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            hint.setAttribute('x', x + w - 8);
            hint.setAttribute('y', y + 14);
            hint.setAttribute('text-anchor', 'end');
            hint.setAttribute('fill', 'rgba(255,255,255,0.5)');
            hint.setAttribute('font-size', '8');
            hint.textContent = 'click to toggle';
            g.appendChild(hint);
        }
        
        // Main label
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('x', x + 8);
        label.setAttribute('y', y + 32);
        label.setAttribute('fill', 'white');
        label.setAttribute('font-size', '11');
        label.setAttribute('font-weight', '500');
        const maxChars = Math.floor(w / 7);
        label.textContent = node.label.length > maxChars ? node.label.substring(0, maxChars - 2) + '..' : node.label;
        g.appendChild(label);
        
        // Click handler for assumptions
        if (node.type === 'assumption') {
            g.addEventListener('click', () => {
                node.toggleAssumptionStatus();
                this.render(this.svgGroup);
            });
        }
        
        group.appendChild(g);
    }

    setZoom(zoom) {
        this.zoom = Math.max(0.3, Math.min(2, zoom));
        this._applyTransform();
    }

    setPan(x, y) {
        this.panX = x;
        this.panY = y;
        this._applyTransform();
    }

    _applyTransform() {
        if (this.svgGroup) {
            this.svgGroup.setAttribute('transform', `translate(${this.panX}, ${this.panY}) scale(${this.zoom})`);
        }
    }

    centerView(containerWidth, containerHeight) {
        this.zoom = 0.9;
        this.panX = 0;
        this.panY = 10;
        this._applyTransform();
    }

    toJSON() {
        return {
            decisionId: this.decisionId,
            root: this.root ? this.root.toJSON() : null
        };
    }

    static fromJSON(data) {
        const tree = new DecisionTree(data.decisionId);
        if (data.root) {
            tree.root = DecisionNode.fromJSON(data.root);
            const addToMap = (node) => {
                tree.nodeMap.set(node.id, node);
                node.children.forEach(addToMap);
            };
            addToMap(tree.root);
        }
        return tree;
    }
}

function generateId() {
    return 'node-' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

window.DecisionTree = DecisionTree;
window.DecisionNode = DecisionNode;
window.generateId = generateId;
