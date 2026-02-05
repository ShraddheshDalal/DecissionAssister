/**
 * Decision Tree Engine - Branching Layout
 * Shows separate branches for each vendor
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
        this.metadata = { createdAt: new Date().toISOString(), questionId: null };
        this.valid = true;
        this.mitigated = false;
    }

    addChild(node) {
        node.parent = this;
        this.children.push(node);
        return node;
    }

    toJSON() {
        return {
            id: this.id, type: this.type, label: this.label, value: this.value,
            confidence: this.confidence, children: this.children.map(c => c.toJSON()),
            metadata: this.metadata, valid: this.valid, mitigated: this.mitigated
        };
    }

    static fromJSON(data, parent = null) {
        const node = new DecisionNode(data.id, data.type, data.label, data.value, data.confidence);
        node.metadata = data.metadata || {};
        node.valid = data.valid !== undefined ? data.valid : true;
        node.mitigated = data.mitigated || false;
        node.parent = parent;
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
        
        const boxW = 180;
        const boxH = 45;
        const vGap = 35;
        const hGap = 30;
        
        const colors = {
            goal: '#6366f1', option: '#3b82f6', priority: '#8b5cf6',
            assumption: '#f59e0b', confidence: '#10b981', risk: '#ef4444'
        };
        
        // Calculate positions for all nodes
        const positions = new Map();
        
        // Layout algorithm
        const layoutNode = (node, x, y, depth) => {
            positions.set(node.id, { x, y, node });
            
            if (node.children.length === 0) return;
            
            // Check if this is a branching point (options node with vendor children)
            const isVendorBranch = node.type === 'option' && 
                node.children.length > 1 && 
                node.children[0].type === 'option';
            
            if (isVendorBranch) {
                // Spread children horizontally
                const totalWidth = node.children.length * (boxW + hGap) - hGap;
                let startX = x - totalWidth / 2 + boxW / 2;
                
                node.children.forEach((child, i) => {
                    const childX = startX + i * (boxW + hGap);
                    layoutNode(child, childX, y + boxH + vGap, depth + 1);
                });
            } else {
                // Stack children vertically under parent
                let childY = y + boxH + vGap;
                node.children.forEach(child => {
                    layoutNode(child, x, childY, depth + 1);
                    
                    // Calculate height of this subtree
                    const subtreeHeight = getSubtreeHeight(child, boxH, vGap);
                    childY += subtreeHeight;
                });
            }
        };
        
        const getSubtreeHeight = (node, boxH, vGap) => {
            if (node.children.length === 0) return boxH + vGap;
            
            // Check if children branch horizontally
            const isHorizontal = node.children.length > 1 && 
                node.children[0].type === 'option' && node.type === 'option';
            
            if (isHorizontal) {
                // Find max height among branches
                let maxHeight = 0;
                node.children.forEach(child => {
                    const h = getSubtreeHeight(child, boxH, vGap);
                    if (h > maxHeight) maxHeight = h;
                });
                return boxH + vGap + maxHeight;
            } else {
                // Sum heights for vertical stacking
                let totalHeight = boxH + vGap;
                node.children.forEach(child => {
                    totalHeight += getSubtreeHeight(child, boxH, vGap);
                });
                return totalHeight;
            }
        };
        
        // Start layout from root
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
            this._renderBox(svgGroup, node, x - boxW/2, y, boxW, boxH, colors);
        });
    }

    _renderEdge(group, x1, y1, x2, y2) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        
        // Straight vertical or angled line
        if (Math.abs(x1 - x2) < 5) {
            // Vertical line
            path.setAttribute('d', `M ${x1} ${y1} L ${x2} ${y2}`);
        } else {
            // Angled line with curve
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
        const ax = x2;
        const ay = y2;
        arrow.setAttribute('points', `${ax},${ay} ${ax-5},${ay-7} ${ax+5},${ay-7}`);
        arrow.setAttribute('fill', '#6366f1');
        arrow.setAttribute('fill-opacity', '0.6');
        group.appendChild(arrow);
    }

    _renderBox(group, node, x, y, w, h, colors) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        
        // Box
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', w);
        rect.setAttribute('height', h);
        rect.setAttribute('rx', '8');
        rect.setAttribute('fill', colors[node.type] || '#6366f1');
        g.appendChild(rect);
        
        // Type label (small)
        const typeText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        typeText.setAttribute('x', x + 8);
        typeText.setAttribute('y', y + 14);
        typeText.setAttribute('fill', 'rgba(255,255,255,0.7)');
        typeText.setAttribute('font-size', '9');
        typeText.setAttribute('font-weight', '600');
        typeText.textContent = node.type.toUpperCase();
        g.appendChild(typeText);
        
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
        // Simple centering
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
