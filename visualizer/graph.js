// 基础 Graph 库 - 参考 reactflow 设计
// 使用 SVG 渲染节点和连接线

const Graph = {
    // 编辑器实例
    container: null,
    svg: null,
    nodesGroup: null,
    edgesGroup: null,
    
    // 状态
    nodes: new Map(),  // Map<nodeId, nodeData>
    edges: new Map(),  // Map<edgeId, edgeData>
    selectedNodeId: null,
    selectedEdgeId: null,
    
    // 视图状态
    viewport: {
        x: 0,
        y: 0,
        zoom: 1
    },
    
    // 交互状态
    isDragging: false,
    isPanning: false,
    dragStartPos: { x: 0, y: 0 },
    panStartPos: { x: 0, y: 0 },
    connectingFrom: null,  // 正在连接的源节点ID
    tempLineMouseMove: null,  // 临时连接线鼠标移动事件处理
    tempLineMouseUp: null,  // 临时连接线鼠标释放事件处理
    
    // 事件监听器
    listeners: {
        nodecreated: [],
        noderemoved: [],
        nodeselect: [],
        nodedeselect: [],
        nodetranslate: [],
        connectioncreated: [],
        connectionremoved: [],
        edgecontextmenu: []
    },
    
    // 初始化
    init(containerElement) {
        if (!containerElement) {
            console.error('Graph: 容器元素不存在');
            return;
        }
        
        this.container = containerElement;
        this.container.innerHTML = '';
        this.container.style.position = 'relative';
        this.container.style.overflow = 'hidden';
        this.container.style.background = '#ffffff';
        // 禁用文本选择，避免拖动时触发文字框选
        this.container.style.userSelect = 'none';
        this.container.style.webkitUserSelect = 'none';
        this.container.style.mozUserSelect = 'none';
        this.container.style.msUserSelect = 'none';
        
        // 创建 SVG
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svg.style.width = '100%';
        this.svg.style.height = '100%';
        this.svg.style.position = 'absolute';
        this.svg.style.top = '0';
        this.svg.style.left = '0';
        this.svg.style.cursor = 'grab';
        // 禁用文本选择
        this.svg.style.userSelect = 'none';
        this.svg.style.webkitUserSelect = 'none';
        this.svg.style.mozUserSelect = 'none';
        this.svg.style.msUserSelect = 'none';
        
        // 创建分组
        this.edgesGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        this.edgesGroup.setAttribute('class', 'graph-edges');
        this.svg.appendChild(this.edgesGroup);
        
        this.nodesGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        this.nodesGroup.setAttribute('class', 'graph-nodes');
        this.svg.appendChild(this.nodesGroup);
        
        this.container.appendChild(this.svg);
        
        // 设置事件监听
        this.setupEventListeners();
        
        // 更新视图
        this.updateViewport();
    },
    
    // 设置事件监听
    setupEventListeners() {
        // 鼠标按下 - 开始拖拽或平移
        this.svg.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return; // 只处理左键
            
            const point = this.getSVGPoint(e);
            
            // 检查是否点击了节点
            const clickedNode = this.getNodeAtPoint(point.x, point.y);
            
            if (clickedNode) {
                // 开始拖拽节点
                this.isDragging = true;
                this.dragStartPos = { x: point.x, y: point.y };
                this.selectNode(clickedNode.id);
            } else {
                // 点击空白处，取消节点和连接线选择
                this.deselectNode();
                this.deselectEdge();
                // 开始平移画布
                this.isPanning = true;
                this.panStartPos = { x: e.clientX, y: e.clientY };
                this.svg.style.cursor = 'grabbing';
            }
        });
        
        // 鼠标移动
        this.svg.addEventListener('mousemove', (e) => {
            // 在拖拽或连接过程中防止文本选择
            if (this.isDragging || this.isPanning || this.connectingFrom) {
                e.preventDefault();
            }
            
            const point = this.getSVGPoint(e);
            
            if (this.isDragging && this.selectedNodeId) {
                // 拖拽节点
                const node = this.nodes.get(this.selectedNodeId);
                if (node) {
                    const dx = point.x - this.dragStartPos.x;
                    const dy = point.y - this.dragStartPos.y;
                    
                    node.x += dx;
                    node.y += dy;
                    
                    this.dragStartPos = { x: point.x, y: point.y };
                    this.updateNodePosition(node);
                    this.updateConnectedEdges(node.id);
                    this.emit('nodetranslate', node);
                }
            } else if (this.isPanning) {
                // 平移画布
                const dx = e.clientX - this.panStartPos.x;
                const dy = e.clientY - this.panStartPos.y;
                
                this.viewport.x += dx / this.viewport.zoom;
                this.viewport.y += dy / this.viewport.zoom;
                
                this.panStartPos = { x: e.clientX, y: e.clientY };
                this.updateViewport();
            }
        });
        
        // 鼠标释放
        this.svg.addEventListener('mouseup', (e) => {
            if (this.isDragging) {
                this.isDragging = false;
            }
            if (this.isPanning) {
                this.isPanning = false;
                this.svg.style.cursor = 'grab';
            }
        });
        
        // 鼠标离开
        this.svg.addEventListener('mouseleave', () => {
            this.isDragging = false;
            this.isPanning = false;
            this.svg.style.cursor = 'grab';
        });
        
        // 右键菜单
        this.svg.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const point = this.getSVGPoint(e);
            const clickedNode = this.getNodeAtPoint(point.x, point.y);
            
            if (clickedNode) {
                // 触发节点右键事件（由外部处理）
                this.emit('nodecontextmenu', clickedNode, e);
            } else {
                // 触发空白处右键事件（由外部处理）
                this.emit('canvascontextmenu', point, e);
            }
        });
        
        // 双击节点
        this.svg.addEventListener('dblclick', (e) => {
            const point = this.getSVGPoint(e);
            const clickedNode = this.getNodeAtPoint(point.x, point.y);
            
            if (clickedNode) {
                this.emit('nodedblclick', clickedNode);
            }
        });
        
        // 滚轮缩放
        this.svg.addEventListener('wheel', (e) => {
            e.preventDefault();
            
            const delta = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.max(0.1, Math.min(3, this.viewport.zoom * delta));
            
            const point = this.getSVGPoint(e);
            const zoomFactor = newZoom / this.viewport.zoom;
            
            this.viewport.x = point.x - (point.x - this.viewport.x) * zoomFactor;
            this.viewport.y = point.y - (point.y - this.viewport.y) * zoomFactor;
            this.viewport.zoom = newZoom;
            
            this.updateViewport();
        });
        
        // 窗口大小变化
        window.addEventListener('resize', () => {
            this.updateViewport();
        });
    },
    
    // 获取 SVG 坐标点
    getSVGPoint(event) {
        const rect = this.svg.getBoundingClientRect();
        const x = (event.clientX - rect.left) / this.viewport.zoom - this.viewport.x;
        const y = (event.clientY - rect.top) / this.viewport.zoom - this.viewport.y;
        return { x, y };
    },
    
    // 获取指定位置的节点
    getNodeAtPoint(x, y) {
        for (const [nodeId, node] of this.nodes) {
            const nodeElement = document.getElementById(`graph-node-${nodeId}`);
            if (!nodeElement) continue;
            
            const bbox = nodeElement.getBBox();
            const nodeX = node.x;
            const nodeY = node.y;
            const nodeWidth = bbox.width || 200;
            const nodeHeight = bbox.height || 100;
            
            if (x >= nodeX && x <= nodeX + nodeWidth &&
                y >= nodeY && y <= nodeY + nodeHeight) {
                return node;
            }
        }
        return null;
    },
    
    // 更新视口
    updateViewport() {
        if (!this.nodesGroup || !this.edgesGroup) return;
        
        const transform = `translate(${this.viewport.x}, ${this.viewport.y}) scale(${this.viewport.zoom})`;
        this.nodesGroup.setAttribute('transform', transform);
        this.edgesGroup.setAttribute('transform', transform);
    },
    
    // 添加节点
    addNode(nodeData) {
        console.log('Graph: addNode 被调用', nodeData);
        
        if (!nodeData || !nodeData.id) {
            console.error('Graph: 节点数据无效', nodeData);
            return null;
        }
        
        if (!this.svg || !this.nodesGroup) {
            console.error('Graph: SVG 或 nodesGroup 未初始化', {
                svg: !!this.svg,
                nodesGroup: !!this.nodesGroup
            });
            return null;
        }
        
        const node = {
            id: nodeData.id,
            x: nodeData.x || 0,
            y: nodeData.y || 0,
            width: nodeData.width || 220,
            height: nodeData.height || 130,
            data: nodeData.data || {},
            ...nodeData
        };
        
        console.log('Graph: 创建节点对象', node);
        
        this.nodes.set(node.id, node);
        
        try {
            this.renderNode(node);
            console.log('Graph: 节点渲染完成', node.id);
        } catch (e) {
            console.error('Graph: 节点渲染失败', e, node);
        }
        
        this.emit('nodecreated', node);
        
        return node;
    },
    
    // 渲染节点
    renderNode(node) {
        console.log('Graph: renderNode 开始', node.id, node);
        
        if (!this.svg || !this.nodesGroup) {
            console.error('Graph: SVG 或 nodesGroup 未初始化，无法渲染节点');
            return;
        }
        
        // 移除旧节点（如果存在）
        const oldElement = document.getElementById(`graph-node-${node.id}`);
        if (oldElement) {
            console.log('Graph: 移除旧节点', node.id);
            oldElement.remove();
        }
        
        // 调试：检查节点数据
        if (!node.data || !node.data.tool) {
            console.warn('Graph: 节点缺少 tool 数据', node);
        }
        
        // 创建节点组
        const nodeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        nodeGroup.setAttribute('id', `graph-node-${node.id}`);
        nodeGroup.setAttribute('class', 'graph-node');
        nodeGroup.setAttribute('transform', `translate(${node.x}, ${node.y})`);
        
        console.log('Graph: 创建节点组', {
            id: node.id,
            transform: `translate(${node.x}, ${node.y})`,
            width: node.width,
            height: node.height
        });
        
        // 创建卡片阴影（使用滤镜）
        let defs = this.svg.querySelector('defs');
        if (!defs) {
            defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
            this.svg.appendChild(defs);
        }
        
        // 创建阴影滤镜（如果不存在）
        let filter = defs.querySelector('#card-shadow');
        if (!filter) {
            filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
            filter.setAttribute('id', 'card-shadow');
            filter.setAttribute('x', '-50%');
            filter.setAttribute('y', '-50%');
            filter.setAttribute('width', '200%');
            filter.setAttribute('height', '200%');
            
            const feGaussianBlur = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
            feGaussianBlur.setAttribute('in', 'SourceAlpha');
            feGaussianBlur.setAttribute('stdDeviation', '3');
            
            const feOffset = document.createElementNS('http://www.w3.org/2000/svg', 'feOffset');
            feOffset.setAttribute('dx', '0');
            feOffset.setAttribute('dy', '2');
            feOffset.setAttribute('result', 'offsetblur');
            
            const feComponentTransfer = document.createElementNS('http://www.w3.org/2000/svg', 'feComponentTransfer');
            feComponentTransfer.setAttribute('in', 'offsetblur');
            const feFuncA = document.createElementNS('http://www.w3.org/2000/svg', 'feFuncA');
            feFuncA.setAttribute('type', 'linear');
            feFuncA.setAttribute('slope', '0.3');
            feComponentTransfer.appendChild(feFuncA);
            
            const feMerge = document.createElementNS('http://www.w3.org/2000/svg', 'feMerge');
            const feMergeNode1 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
            feMergeNode1.setAttribute('in', feComponentTransfer);
            const feMergeNode2 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
            feMergeNode2.setAttribute('in', 'SourceGraphic');
            feMerge.appendChild(feMergeNode1);
            feMerge.appendChild(feMergeNode2);
            
            filter.appendChild(feGaussianBlur);
            filter.appendChild(feOffset);
            filter.appendChild(feComponentTransfer);
            filter.appendChild(feMerge);
            defs.appendChild(filter);
        }
        
        // 创建卡片背景矩形
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('width', node.width);
        rect.setAttribute('height', node.height);
        rect.setAttribute('rx', '16');
        rect.setAttribute('ry', '16');
        rect.setAttribute('fill', '#ffffff');
        rect.setAttribute('stroke', this.getNodeBorderColor(node));
        rect.setAttribute('stroke-width', node.id === this.selectedNodeId ? '2.5' : '1.5');
        rect.setAttribute('class', `graph-node-rect ${this.getNodeStatusClass(node)}`);
        rect.setAttribute('filter', 'url(#card-shadow)');
        nodeGroup.appendChild(rect);
        
        // 创建节点文本（支持多行）
        const label = this.getNodeLabel(node);
        const lines = label.split('\n').filter(line => line.trim() !== '');
        
        if (lines.length === 0) {
            lines.push(node.id || '节点');
        }
        
        // 卡片样式布局
        const cardHeaderHeight = 44;
        const cardPadding = 16;
        const firstLineFontSize = 15;
        const otherLineFontSize = 13;
        const contentLineHeight = 22;
        
        // 标题位置
        const titleY = cardHeaderHeight / 2;
        
        // 创建标题分隔线
        const divider = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        divider.setAttribute('x1', '0');
        divider.setAttribute('y1', String(cardHeaderHeight));
        divider.setAttribute('x2', String(node.width));
        divider.setAttribute('y2', String(cardHeaderHeight));
        divider.setAttribute('stroke', '#e5e7eb');
        divider.setAttribute('stroke-width', '1');
        nodeGroup.appendChild(divider);
        
        // 内容区域起始位置
        const contentStartY = cardHeaderHeight + cardPadding;
        
        // 创建文本组
        const textGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        textGroup.setAttribute('class', 'graph-node-text-group');
        
        lines.forEach((line, index) => {
            if (!line || line.trim() === '') return;
            
            const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            
            if (index === 0) {
                // 标题：左对齐，粗体
                text.setAttribute('x', String(cardPadding));
                text.setAttribute('y', String(titleY));
                text.setAttribute('font-size', String(firstLineFontSize));
                text.setAttribute('fill', '#111827');
                text.setAttribute('font-weight', '700');
            } else {
                // 内容行：左对齐
                const lineY = contentStartY + (index - 1) * contentLineHeight;
                text.setAttribute('x', String(cardPadding));
                text.setAttribute('y', String(lineY));
                text.setAttribute('font-size', String(otherLineFontSize));
                text.setAttribute('fill', '#6b7280');
                text.setAttribute('font-weight', '400');
            }
            
            text.setAttribute('text-anchor', 'start');
            text.setAttribute('dominant-baseline', 'middle');
            text.setAttribute('font-family', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
            text.setAttribute('pointer-events', 'none');
            text.appendChild(document.createTextNode(line.trim()));
            textGroup.appendChild(text);
        });
        
        nodeGroup.appendChild(textGroup);
        
        // 检查节点是否有输出连接
        const hasOutputConnection = this.edges && Array.from(this.edges.values()).some(edge => edge.source === node.id);
        
        // 检查节点是否有输入连接
        const hasInputConnection = this.edges && Array.from(this.edges.values()).some(edge => edge.target === node.id);
        
        // 创建输出连接点
        const outputCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        outputCircle.setAttribute('cx', node.width);
        outputCircle.setAttribute('cy', node.height / 2);
        outputCircle.setAttribute('r', '8');
        outputCircle.setAttribute('fill', hasOutputConnection ? '#667eea' : '#ffffff');
        outputCircle.setAttribute('stroke', hasOutputConnection ? '#667eea' : '#d1d5db');
        outputCircle.setAttribute('stroke-width', '2');
        outputCircle.setAttribute('class', 'graph-node-output');
        outputCircle.setAttribute('data-node-id', node.id);
        outputCircle.style.cursor = 'pointer';
        outputCircle.style.transition = 'all 0.2s';
        
        // 输出点悬停效果
        outputCircle.addEventListener('mouseenter', () => {
            outputCircle.setAttribute('r', '10');
        });
        outputCircle.addEventListener('mouseleave', () => {
            outputCircle.setAttribute('r', '8');
        });
        
        // 输出点点击事件
        outputCircle.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            this.startConnection(node.id);
        });
        
        // 创建输入连接点
        const inputCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        inputCircle.setAttribute('cx', 0);
        inputCircle.setAttribute('cy', node.height / 2);
        inputCircle.setAttribute('r', '8');
        inputCircle.setAttribute('fill', hasInputConnection ? '#667eea' : '#ffffff');
        inputCircle.setAttribute('stroke', hasInputConnection ? '#667eea' : '#d1d5db');
        inputCircle.setAttribute('stroke-width', '2');
        inputCircle.setAttribute('class', 'graph-node-input');
        inputCircle.setAttribute('data-node-id', node.id);
        inputCircle.style.cursor = 'pointer';
        inputCircle.style.transition = 'all 0.2s';
        
        // 输入点悬停效果
        inputCircle.addEventListener('mouseenter', () => {
            inputCircle.setAttribute('r', '10');
        });
        inputCircle.addEventListener('mouseleave', () => {
            inputCircle.setAttribute('r', '8');
        });
        
        // 输入点点击事件
        inputCircle.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            e.preventDefault(); // 防止默认行为
            if (this.connectingFrom) {
                // 先移除 mouseup 监听器，避免取消连接
                if (this.tempLineMouseUp) {
                    this.svg.removeEventListener('mouseup', this.tempLineMouseUp);
                    this.tempLineMouseUp = null;
                }
                // 完成连接
                const sourceNodeId = this.connectingFrom;
                this.completeConnection(sourceNodeId, node.id);
            }
        });
        
        // 组装节点（注意顺序：先添加矩形，再添加文本，最后添加连接点）
        // rect 和 textGroup 已经在上面添加到 nodeGroup 了
        nodeGroup.appendChild(outputCircle);
        nodeGroup.appendChild(inputCircle);
        
        // 验证节点组内容
        const textElements = nodeGroup.querySelectorAll('text');
        const rectElements = nodeGroup.querySelectorAll('rect');
        const circleElements = nodeGroup.querySelectorAll('circle');
        
        console.log('Graph: 节点组内容统计', {
            nodeId: node.id,
            textCount: textElements.length,
            rectCount: rectElements.length,
            circleCount: circleElements.length,
            totalChildren: nodeGroup.children.length,
            childTypes: Array.from(nodeGroup.children).map(c => c.tagName)
        });
        
        // 添加到 nodesGroup
        if (!this.nodesGroup) {
            console.error('Graph: nodesGroup 不存在，无法添加节点');
            return;
        }
        
        try {
            this.nodesGroup.appendChild(nodeGroup);
            console.log('Graph: 节点组已添加到 nodesGroup', node.id);
            
            // 验证是否成功添加
            const addedNode = document.getElementById(`graph-node-${node.id}`);
            if (addedNode) {
                console.log('Graph: 节点已成功添加到 DOM', node.id);
                console.log('Graph: 节点位置', {
                    x: node.x,
                    y: node.y,
                    transform: addedNode.getAttribute('transform'),
                    parent: addedNode.parentElement ? addedNode.parentElement.tagName : 'none'
                });
            } else {
                console.error('Graph: 节点添加后未在 DOM 中找到', node.id);
            }
        } catch (e) {
            console.error('Graph: 添加节点到 nodesGroup 失败', e, node);
        }
        
        // 延迟验证（确保 DOM 更新完成）
        setTimeout(() => {
            const addedNode = document.getElementById(`graph-node-${node.id}`);
            if (addedNode) {
                const texts = addedNode.querySelectorAll('text');
                const rects = addedNode.querySelectorAll('rect');
                console.log('Graph: 延迟验证 - DOM 中的元素', {
                    nodeId: node.id,
                    textCount: texts.length,
                    rectCount: rects.length,
                    bbox: addedNode.getBBox ? addedNode.getBBox() : 'no bbox'
                });
            } else {
                console.error('Graph: 延迟验证 - 节点未找到', node.id);
            }
        }, 100);
        
        // 更新连接线
        this.updateConnectedEdges(node.id);
    },
    
    // 获取节点标签
    getNodeLabel(node) {
        // 获取节点ID
        let nodeId = node.id || '000000';
        
        // 计算任务编号（ID 是 6 位数字，如 000000 -> 任务 1）
        let taskNumber = 1;
        const numericId = parseInt(nodeId, 10);
        if (!isNaN(numericId)) {
            taskNumber = numericId + 1;
        }
        
        // 获取工具名称
        let toolName = '未知工具';
        if (node.data && node.data.tool && node.data.tool.name) {
            toolName = node.data.tool.name;
        } else if (node.data && node.data.title) {
            const titleLines = node.data.title.split('\n');
            if (titleLines.length > 1) {
                toolName = titleLines[1].trim();
            }
        }
        
        // 获取状态
        const status = (node.data && node.data.status) || 'pending';
        const statusText = this.getStatusText(status);
        const statusIcon = this.getStatusIcon(status);
        
        // 获取执行时间
        let timeStr = '--:--';
        if (node.data && node.data.executionTime !== null && node.data.executionTime !== undefined && node.data.executionTime > 0) {
            timeStr = this.formatExecutionTime(node.data.executionTime);
        }
        
        // 构建标签：标题为"任务 N - ID"，内容为详细信息（不含 ID）
        let label = `任务 ${taskNumber} - ${nodeId}`;
        label += `\n名称: ${toolName}`;
        label += `\n状态: ${statusIcon} ${statusText}`;
        label += `\n耗时: ${timeStr}`;
        
        return label;
    },
    
    // 获取状态文本（辅助方法）
    getStatusText(status) {
        switch(status) {
            case 'running':
                return '执行中';
            case 'success':
                return '成功';
            case 'error':
                return '失败';
            default:
                return '待执行';
        }
    },
    
    // 获取状态图标（辅助方法）
    getStatusIcon(status) {
        switch(status) {
            case 'running':
                return '⏳';
            case 'success':
                return '✓';
            case 'error':
                return '✗';
            default:
                return '';
        }
    },
    
    // 格式化执行时间（辅助方法）
    formatExecutionTime(ms) {
        if (!ms || ms < 0) return '00:00';
        const totalSeconds = Math.floor(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },
    
    // 获取节点边框颜色
    getNodeBorderColor(node) {
        // 只有选中的节点才激活（蓝色），其他都是正常状态（灰色）
        if (node.id === this.selectedNodeId) {
            return '#667eea';
        }
        // 未选中的节点统一使用灰色边框，不根据状态改变颜色
        return '#e5e7eb';
    },
    
    // 获取状态圆形图标颜色
    getStatusCircleColor(status) {
        switch(status) {
            case 'running':
                return '#3b82f6'; // 蓝色
            case 'success':
                return '#10b981'; // 绿色
            case 'error':
                return '#ef4444'; // 红色
            default:
                return '#d1d5db'; // 灰色（待执行）
        }
    },
    
    // 获取节点状态类
    getNodeStatusClass(node) {
        if (node.data && node.data.status) {
            return `graph-node-${node.data.status}`;
        }
        return '';
    },
    
    // 更新节点位置
    updateNodePosition(node) {
        const nodeElement = document.getElementById(`graph-node-${node.id}`);
        if (nodeElement) {
            // 使用 requestAnimationFrame 确保平滑更新，避免抖动
            requestAnimationFrame(() => {
                if (nodeElement) {
                    nodeElement.setAttribute('transform', `translate(${node.x}, ${node.y})`);
                }
            });
        }
    },
    
    // 选择节点
    selectNode(nodeId) {
        // 取消之前的选择
        if (this.selectedNodeId && this.selectedNodeId !== nodeId) {
            const oldNodeId = this.selectedNodeId;
            const oldNode = this.nodes.get(oldNodeId);
            if (oldNode) {
                // 直接更新旧节点的边框样式，移除选中效果
                const oldNodeElement = document.getElementById(`graph-node-${oldNodeId}`);
                if (oldNodeElement) {
                    const rect = oldNodeElement.querySelector('rect');
                    if (rect) {
                        rect.setAttribute('stroke', '#9ca3af'); // 灰色边框
                        rect.setAttribute('stroke-width', '1.5'); // 正常宽度
                    }
                }
                // 触发节点取消选择事件
                this.emit('nodedeselect', oldNode);
            }
        }
        
        // 设置新的选中节点
        this.selectedNodeId = nodeId;
        const node = this.nodes.get(nodeId);
        if (node) {
            // 渲染新节点，添加选中样式
            this.renderNode(node);
        }

        this.emit('nodeselect', node);
    },
    
    // 取消选择节点
    deselectNode() {
        if (this.selectedNodeId) {
            const oldNode = this.nodes.get(this.selectedNodeId);
            if (oldNode) {
                this.selectedNodeId = null;
                this.renderNode(oldNode);
                // 触发节点取消选择事件
                this.emit('nodedeselect', oldNode);
            }
        }
    },
    
    // 移除节点
    removeNode(nodeId) {
        const node = this.nodes.get(nodeId);
        if (!node) return;
        
        // 移除相关连接
        const edgesToRemove = [];
        for (const [edgeId, edge] of this.edges) {
            if (edge.source === nodeId || edge.target === nodeId) {
                edgesToRemove.push(edgeId);
            }
        }
        edgesToRemove.forEach(edgeId => this.removeEdge(edgeId));
        
        // 移除节点元素
        const nodeElement = document.getElementById(`graph-node-${nodeId}`);
        if (nodeElement) {
            nodeElement.remove();
        }
        
        this.nodes.delete(nodeId);
        
        if (this.selectedNodeId === nodeId) {
            this.selectedNodeId = null;
        }
        
        this.emit('noderemoved', node);
    },
    
    // 开始连接
    startConnection(sourceNodeId) {
        console.log('Graph: 开始连接', sourceNodeId);
        this.connectingFrom = sourceNodeId;
        this.svg.style.cursor = 'crosshair';
        // 在连接过程中禁用文本选择
        this.svg.style.userSelect = 'none';
        this.container.style.userSelect = 'none';
        
        // 创建临时连接线预览
        this.createTempConnectionLine(sourceNodeId);
    },
    
    // 创建临时连接线预览
    createTempConnectionLine(sourceNodeId) {
        // 移除旧的临时连接线
        const oldTemp = document.getElementById('temp-connection-line');
        if (oldTemp) {
            oldTemp.remove();
        }
        
        const sourceNode = this.nodes.get(sourceNodeId);
        if (!sourceNode) return;
        
        // 创建临时连接线
        const tempLine = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        tempLine.setAttribute('id', 'temp-connection-line');
        tempLine.setAttribute('stroke', '#667eea');
        tempLine.setAttribute('stroke-width', '2');
        tempLine.setAttribute('stroke-dasharray', '5,5');
        tempLine.setAttribute('fill', 'none');
        tempLine.setAttribute('opacity', '0.6');
        this.edgesGroup.appendChild(tempLine);
        
        // 更新临时连接线位置
        const updateTempLine = (e) => {
            // 防止文本选择
            e.preventDefault();
            const point = this.getSVGPoint(e);
            const sourceX = sourceNode.x + sourceNode.width;
            const sourceY = sourceNode.y + sourceNode.height / 2;
            
            const dx = point.x - sourceX;
            const controlOffset = Math.min(Math.abs(dx) / 2, 100);
            const d = `M ${sourceX} ${sourceY} C ${sourceX + controlOffset} ${sourceY}, ${point.x - controlOffset} ${point.y}, ${point.x} ${point.y}`;
            tempLine.setAttribute('d', d);
        };
        
        // 监听鼠标移动
        this.tempLineMouseMove = updateTempLine;
        this.svg.addEventListener('mousemove', updateTempLine);
        
        // 监听鼠标释放（取消连接）
        const cancelConnection = (e) => {
            if (e.button === 0) { // 左键
                // 检查是否点击了输入点，如果是则不取消连接
                const target = e.target;
                if (target && target.classList && target.classList.contains('graph-node-input')) {
                    return; // 点击了输入点，不取消连接
                }
                this.cancelConnection();
            }
        };
        this.svg.addEventListener('mouseup', cancelConnection);
        this.tempLineMouseUp = cancelConnection;
    },
    
    // 取消连接
    cancelConnection() {
        console.log('Graph: 取消连接');
        this.connectingFrom = null;
        this.svg.style.cursor = 'grab';
        
        // 移除临时连接线
        const tempLine = document.getElementById('temp-connection-line');
        if (tempLine) {
            tempLine.remove();
        }
        
        // 移除事件监听
        if (this.tempLineMouseMove) {
            this.svg.removeEventListener('mousemove', this.tempLineMouseMove);
            this.tempLineMouseMove = null;
        }
        if (this.tempLineMouseUp) {
            this.svg.removeEventListener('mouseup', this.tempLineMouseUp);
            this.tempLineMouseUp = null;
        }
    },
    
    // 完成连接
    completeConnection(sourceNodeId, targetNodeId) {
        console.log('Graph: 完成连接', sourceNodeId, '->', targetNodeId);
        
        // 移除临时连接线
        const tempLine = document.getElementById('temp-connection-line');
        if (tempLine) {
            tempLine.remove();
        }
        
        // 移除事件监听
        if (this.tempLineMouseMove) {
            this.svg.removeEventListener('mousemove', this.tempLineMouseMove);
            this.tempLineMouseMove = null;
        }
        if (this.tempLineMouseUp) {
            this.svg.removeEventListener('mouseup', this.tempLineMouseUp);
            this.tempLineMouseUp = null;
        }
        
        if (sourceNodeId === targetNodeId) {
            this.connectingFrom = null;
            this.svg.style.cursor = 'grab';
            return;
        }
        
        // 检查是否会产生循环引用
        if (this.wouldCreateCycle(sourceNodeId, targetNodeId)) {
            console.log('Graph: 检测到循环引用，拒绝连接');
            alert('不能创建循环连接！');
            this.connectingFrom = null;
            this.svg.style.cursor = 'grab';
            return;
        }
        
        // 检查是否已存在完全相同的连接（相同的源和目标）
        for (const [edgeId, edge] of this.edges) {
            if (edge.source === sourceNodeId && edge.target === targetNodeId) {
                console.log('Graph: 连接已存在，跳过重复连接');
                this.connectingFrom = null;
                this.svg.style.cursor = 'grab';
                return;
            }
        }
        
        // 删除源节点的所有现有输出连接（每个节点只能有一个输出）
        const edgesToRemove = [];
        for (const [edgeId, edge] of this.edges) {
            if (edge.source === sourceNodeId) {
                edgesToRemove.push(edgeId);
            }
        }
        edgesToRemove.forEach(edgeId => {
            console.log('Graph: 删除旧的输出连接', edgeId);
            this.removeEdge(edgeId);
        });
        
        const edge = {
            id: `edge-${sourceNodeId}-${targetNodeId}`,
            source: sourceNodeId,
            target: targetNodeId
        };
        
        this.addEdge(edge);
        this.connectingFrom = null;
        this.svg.style.cursor = 'grab';
        
        // 触发连接创建事件
        this.emit('connectioncreated', edge);
    },
    
    // 检查是否会产生循环引用
    wouldCreateCycle(sourceNodeId, targetNodeId) {
        // 如果从 targetNodeId 出发能够到达 sourceNodeId，则会产生循环
        const visited = new Set();
        const queue = [targetNodeId];
        
        while (queue.length > 0) {
            const currentId = queue.shift();
            
            if (currentId === sourceNodeId) {
                return true; // 发现循环
            }
            
            if (visited.has(currentId)) {
                continue;
            }
            visited.add(currentId);
            
            // 查找从当前节点出发的所有边
            for (const [edgeId, edge] of this.edges) {
                if (edge.source === currentId && !visited.has(edge.target)) {
                    queue.push(edge.target);
                }
            }
        }
        
        return false;
    },
    
    // 添加连接
    addEdge(edgeData) {
        if (!edgeData || !edgeData.id || !edgeData.source || !edgeData.target) {
            console.error('Graph: 连接数据无效', edgeData);
            return null;
        }
        
        // 检查是否已存在
        if (this.edges.has(edgeData.id)) {
            console.log('Graph: 连接已存在，更新', edgeData.id);
            const existingEdge = this.edges.get(edgeData.id);
            this.renderEdge(existingEdge);
            // 更新连接点样式
            this.updateConnectionPoints(existingEdge.source);
            this.updateConnectionPoints(existingEdge.target);
            return existingEdge;
        }
        
        const edge = {
            id: edgeData.id,
            source: edgeData.source,
            target: edgeData.target,
            ...edgeData
        };
        
        console.log('Graph: 添加连接', edge);
        
        this.edges.set(edge.id, edge);
        this.renderEdge(edge);
        
        // 更新连接点样式
        this.updateConnectionPoints(edge.source);
        this.updateConnectionPoints(edge.target);
        
        // 注意：事件在 completeConnection 中触发，避免重复
        // this.emit('connectioncreated', edge);
        
        return edge;
    },
    
    // 渲染连接线
    renderEdge(edge) {
        const sourceNode = this.nodes.get(edge.source);
        const targetNode = this.nodes.get(edge.target);
        
        if (!sourceNode || !targetNode) {
            console.error('Graph: 连接线的节点不存在', {
                edgeId: edge.id,
                source: edge.source,
                target: edge.target,
                sourceNode: !!sourceNode,
                targetNode: !!targetNode
            });
            return;
        }
        
        // 移除旧连接（如果存在）
        const oldElement = document.getElementById(`graph-edge-${edge.id}`);
        if (oldElement) {
            oldElement.remove();
        }
        
        // 计算连接点位置（从输出点到输入点）
        const sourceX = sourceNode.x + sourceNode.width;
        const sourceY = sourceNode.y + sourceNode.height / 2;
        const targetX = targetNode.x;
        const targetY = targetNode.y + targetNode.height / 2;
        
        // 使用贝塞尔曲线
        const dx = targetX - sourceX;
        const controlOffset = Math.min(Math.abs(dx) / 2, 100);
        const d = `M ${sourceX} ${sourceY} C ${sourceX + controlOffset} ${sourceY}, ${targetX - controlOffset} ${targetY}, ${targetX} ${targetY}`;
        
        // 创建透明的宽线条作为点击区域（更容易选中）
        const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hitArea.setAttribute('d', d);
        hitArea.setAttribute('fill', 'none');
        hitArea.setAttribute('stroke', 'transparent');
        hitArea.setAttribute('stroke-width', '20'); // 宽的透明区域，便于点击
        hitArea.setAttribute('class', 'graph-edge-hitarea');
        hitArea.setAttribute('id', `graph-edge-hitarea-${edge.id}`);
        hitArea.style.cursor = 'pointer';
        hitArea.style.pointerEvents = 'stroke';
        
        // 创建可见的路径
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', edge.id === this.selectedEdgeId ? '#667eea' : '#9ca3af');
        path.setAttribute('stroke-width', edge.id === this.selectedEdgeId ? '3' : '2');
        path.setAttribute('class', 'graph-edge');
        path.setAttribute('id', `graph-edge-${edge.id}`);
        path.style.pointerEvents = 'none'; // 可见路径不响应事件，由 hitArea 处理
        
        // 在透明区域上添加事件监听器
        hitArea.addEventListener('click', (e) => {
            e.stopPropagation();
            // 单击 - 选择连接
            this.selectEdge(edge.id);
        });
        
        hitArea.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            // 先选中连接线
            this.selectEdge(edge.id);
            // 触发连接线右键菜单事件
            this.emit('edgecontextmenu', edge, e);
        });
        
        if (!this.edgesGroup) {
            console.error('Graph: edgesGroup 不存在，无法添加连接线');
            return;
        }
        
        // 先添加透明的点击区域，再添加可见路径（确保可见路径在上层）
        this.edgesGroup.appendChild(hitArea);
        this.edgesGroup.appendChild(path);
        console.log('Graph: 连接线已渲染', edge.id);
    },
    
    // 选择连接
    selectEdge(edgeId) {
        if (this.selectedEdgeId && this.selectedEdgeId !== edgeId) {
            const oldEdge = this.edges.get(this.selectedEdgeId);
            if (oldEdge) {
                this.renderEdge(oldEdge);
            }
        }
        
        this.selectedEdgeId = edgeId;
        const edge = this.edges.get(edgeId);
        if (edge) {
            this.renderEdge(edge);
        }
    },
    
    // 取消选择连接
    deselectEdge() {
        if (this.selectedEdgeId) {
            const edge = this.edges.get(this.selectedEdgeId);
            if (edge) {
                this.selectedEdgeId = null;
                this.renderEdge(edge);
            }
        }
    },
    
    // 更新与节点相关的所有连接线
    updateConnectedEdges(nodeId) {
        for (const [edgeId, edge] of this.edges) {
            if (edge.source === nodeId || edge.target === nodeId) {
                this.renderEdge(edge);
            }
        }
        
        // 更新连接点样式
        this.updateConnectionPoints(nodeId);
    },
    
    // 更新节点的连接点样式
    updateConnectionPoints(nodeId) {
        const nodeElement = document.getElementById(`graph-node-${nodeId}`);
        if (!nodeElement) return;
        
        // 检查是否有输出连接
        const hasOutputConnection = Array.from(this.edges.values()).some(edge => edge.source === nodeId);
        
        // 检查是否有输入连接
        const hasInputConnection = Array.from(this.edges.values()).some(edge => edge.target === nodeId);
        
        // 更新输出连接点
        const outputCircle = nodeElement.querySelector('.graph-node-output');
        if (outputCircle) {
            outputCircle.setAttribute('fill', hasOutputConnection ? '#667eea' : '#ffffff');
            outputCircle.setAttribute('stroke', hasOutputConnection ? '#667eea' : '#d1d5db');
        }
        
        // 更新输入连接点
        const inputCircle = nodeElement.querySelector('.graph-node-input');
        if (inputCircle) {
            inputCircle.setAttribute('fill', hasInputConnection ? '#667eea' : '#ffffff');
            inputCircle.setAttribute('stroke', hasInputConnection ? '#667eea' : '#d1d5db');
        }
    },
    
    // 移除连接
    removeEdge(edgeId) {
        const edge = this.edges.get(edgeId);
        if (!edge) return;
        
        const edgeElement = document.getElementById(`graph-edge-${edgeId}`);
        if (edgeElement) {
            edgeElement.remove();
        }
        
        this.edges.delete(edgeId);
        
        if (this.selectedEdgeId === edgeId) {
            this.selectedEdgeId = null;
        }
        
        // 更新相关节点的连接点样式
        this.updateConnectionPoints(edge.source);
        this.updateConnectionPoints(edge.target);
        
        this.emit('connectionremoved', edge);
    },
    
    // 获取所有节点
    getNodes() {
        return Array.from(this.nodes.values());
    },
    
    // 获取所有连接
    getEdges() {
        return Array.from(this.edges.values());
    },
    
    // 清空所有节点和连接
    clear() {
        this.nodes.clear();
        this.edges.clear();
        this.selectedNodeId = null;
        this.selectedEdgeId = null;
        
        if (this.nodesGroup) {
            this.nodesGroup.innerHTML = '';
        }
        if (this.edgesGroup) {
            this.edgesGroup.innerHTML = '';
        }
    },
    
    // 事件系统
    on(event, callback) {
        if (!this.listeners[event]) {
            this.listeners[event] = [];
        }
        this.listeners[event].push(callback);
    },
    
    off(event, callback) {
        if (!this.listeners[event]) return;
        const index = this.listeners[event].indexOf(callback);
        if (index > -1) {
            this.listeners[event].splice(index, 1);
        }
    },
    
    emit(event, ...args) {
        if (!this.listeners[event]) return;
        this.listeners[event].forEach(callback => {
            try {
                callback(...args);
            } catch (e) {
                console.error(`Graph: 事件 ${event} 的回调函数执行出错:`, e);
            }
        });
    }
};

// 将 Graph 对象挂载到 window，方便全局访问
window.Graph = Graph;

