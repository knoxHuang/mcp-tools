// 网络图编辑器（编辑模式）- 使用自定义 Graph 库
const NetworkEditor = {
    // Graph 编辑器实例
    editor: null,
    
    // 递归处理参数 schema，展开嵌套的 object 类型
    processParamSchema(schema, prefix = '', required = []) {
        const fields = [];
        
        if (!schema || !schema.properties) {
            return fields;
        }
        
        Object.keys(schema.properties).forEach(key => {
            const prop = schema.properties[key];
            const fullKey = prefix ? `${prefix}.${key}` : key;
            const isRequired = required.includes(key);
            
            // 如果是 object 类型且有 properties，递归处理
            if (prop.type === 'object' && prop.properties) {
                const nestedRequired = prop.required || [];
                const nestedFields = this.processParamSchema(prop, fullKey, nestedRequired);
                fields.push(...nestedFields);
            } else {
                // 普通字段
                fields.push({
                    key: fullKey,
                    prop: prop,
                    isRequired: isRequired,
                    description: prop.description || ''
                });
            }
        });
        
        return fields;
    },
    
    // 根据路径获取嵌套对象的值
    getNestedValue(obj, path) {
        const keys = path.split('.');
        let value = obj;
        for (const key of keys) {
            if (value && typeof value === 'object') {
                value = value[key];
            } else {
                return '';
            }
        }
        return value !== undefined && value !== null ? (typeof value === 'object' ? JSON.stringify(value) : String(value)) : '';
    },
    
    // 根据路径设置嵌套对象的值
    setNestedValue(obj, path, value) {
        const keys = path.split('.');
        let current = obj;
        
        // 创建嵌套对象结构
        for (let i = 0; i < keys.length - 1; i++) {
            const key = keys[i];
            if (!current[key] || typeof current[key] !== 'object') {
                current[key] = {};
            }
            current = current[key];
        }
        
        // 设置最终值
        const lastKey = keys[keys.length - 1];
        // 尝试解析 JSON，如果失败则使用原始值
        try {
            const parsed = JSON.parse(value);
            current[lastKey] = parsed;
        } catch (e) {
            current[lastKey] = value;
        }
    },
    
    // 清理参数对象，移除空字符串和空对象（保留必填参数）
    cleanArguments(args, tool) {
        if (!args || typeof args !== 'object') {
            return {};
        }
        
        const inputSchema = tool.inputSchema;
        const requiredFields = (inputSchema && inputSchema.required) || [];
        
        const cleaned = {};
        
        const cleanObject = (obj, parentPath = '') => {
            const result = {};
            
            for (const key in obj) {
                if (!obj.hasOwnProperty(key)) continue;
                
                const value = obj[key];
                const currentPath = parentPath ? `${parentPath}.${key}` : key;
                const isRequired = requiredFields.includes(key);
                
                // 如果是对象，递归清理
                if (value && typeof value === 'object' && !Array.isArray(value)) {
                    const cleanedNested = cleanObject(value, currentPath);
                    // 只保留非空对象
                    if (Object.keys(cleanedNested).length > 0) {
                        result[key] = cleanedNested;
                    }
                }
                // 如果是必填字段，保留（即使为空）
                else if (isRequired) {
                    result[key] = value;
                }
                // 如果是可选字段，只保留非空值
                else if (value !== '' && value !== null && value !== undefined) {
                    result[key] = value;
                }
            }
            
            return result;
        };
        
        return cleanObject(args);
    },
    
    // 创建节点标签文本
    createNodeLabel(toolName, nodeId, status, executionTime = null) {
        const statusIcon = this.getStatusIcon(status);
        const statusText = this.getStatusText(status);
        
        // 计算任务编号（ID 是 6 位数字，如 000000 -> 任务 1）
        let taskNumber = 1;
        const numericId = parseInt(nodeId, 10);
        if (!isNaN(numericId)) {
            taskNumber = numericId + 1;
        }
        
        // 获取执行时间字符串
        let timeStr = '--:--';
        if (executionTime !== null && executionTime !== undefined && executionTime > 0) {
            timeStr = this.formatExecutionTime(executionTime);
        }
        
        // 构建标签：标题为"任务 N - ID"，内容为详细信息（不含 ID）
        let label = `任务 ${taskNumber} - ${nodeId}`;
        label += `\n名称: ${toolName}`;
        label += `\n状态: ${statusIcon} ${statusText}`;
        label += `\n耗时: ${timeStr}`;
        
        return label;
    },
    
    // 格式化执行时间（毫秒转分钟:秒）
    formatExecutionTime(ms) {
        if (!ms || ms < 0) return '00:00';
        const totalSeconds = Math.floor(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },
    
    // 获取状态文本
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
    
    // 获取状态颜色（背景色）
    getStatusColor(status) {
        switch(status) {
            case 'running':
                return '#3b82f6';
            case 'success':
                return '#10b981';
            case 'error':
                return '#ef4444';
            default:
                return '#9ca3af';
        }
    },
    
    // 获取状态图标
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
    
    
    // 初始化编辑模式网络图
    init() {
        console.log('NetworkEditor: 开始初始化');
        
        const container = document.getElementById('editNetwork');
        if (!container) {
            console.error('NetworkEditor: editNetwork 容器不存在');
            return;
        }
        
        console.log('NetworkEditor: 容器找到', container);
        
        if (!window.Graph) {
            console.error('NetworkEditor: Graph 库未加载');
            return;
        }
        
        console.log('NetworkEditor: Graph 库已加载', window.Graph);
        
        // 初始化 Graph 库
        try {
            Graph.init(container);
            this.editor = Graph;
            console.log('NetworkEditor: Graph 初始化完成', {
                svg: !!Graph.svg,
                nodesGroup: !!Graph.nodesGroup,
                edgesGroup: !!Graph.edgesGroup
            });
        } catch (e) {
            console.error('NetworkEditor: Graph 初始化失败', e);
            return;
        }
        
        // 监听事件
        this.setupEventHandlers();
        
        // 加载现有节点
        this.loadNodesFromState();
        
        // 设置容器尺寸
        this.setupContainerSize(container);
        
        console.log('NetworkEditor: 初始化完成');
    },
    
    // 设置事件处理器
    setupEventHandlers() {
        // 节点删除事件
        this.editor.on('noderemoved', (node) => {
            this.deleteNode(node.id);
        });
        
        // 节点取消选择事件
        this.editor.on('nodedeselect', () => {
            this.hideNodeDetails();
        });
        
        // 连接创建事件
        this.editor.on('connectioncreated', (edge) => {
            console.log('NetworkEditor: 连接创建事件', edge);
            const sourceNode = State.editNodes.find(n => n.id === edge.source);
            if (sourceNode) {
                sourceNode.nextTaskId = edge.target;
                // 不需要再次调用 updateEdgesFromNextTaskIds，因为连接已经创建
                Blueprint.saveCurrentBlueprintData();
                
                // 刷新当前显示的详情（如果有的话）
                // 连接变化会影响所有节点的"下一个任务 ID"可选列表
                this.refreshCurrentNodeDetails();
            }
        });
        
        // 连接删除事件
        this.editor.on('connectionremoved', (edge) => {
            console.log('NetworkEditor: 连接删除事件', edge);
            const sourceNode = State.editNodes.find(n => n.id === edge.source);
            if (sourceNode) {
                sourceNode.nextTaskId = null;
                // 连接已经删除，只需要更新 State
                State.editEdges = State.editEdges.filter(e => e.id !== edge.id);
                Blueprint.saveCurrentBlueprintData();
                
                // 刷新当前显示的详情（如果有的话）
                // 连接变化会影响所有节点的"下一个任务 ID"可选列表
                this.refreshCurrentNodeDetails();
            }
        });
        
        // 节点选择事件和双击检测
        this.setupNodeClickAndDoubleClick();
        
        // 节点右键菜单
        this.editor.on('nodecontextmenu', (node, event) => {
            if (event) {
                event.preventDefault();
                this.showContextMenu(event.clientX, event.clientY, node.id, 'node');
            }
        });
        
        // 连接线右键菜单
        this.editor.on('edgecontextmenu', (edge, event) => {
            if (event) {
                event.preventDefault();
                this.showContextMenu(event.clientX, event.clientY, edge.id, 'edge');
            }
        });
        
        // 空白处右键菜单
        this.editor.on('canvascontextmenu', (point, event) => {
            if (event) {
                event.preventDefault();
                this.showToolsMenu(event.clientX, event.clientY, point.x, point.y);
            }
        });
        
        // 节点移动事件
        this.editor.on('nodetranslate', (node) => {
            const stateNode = State.editNodes.find(n => n.id === node.id);
            if (stateNode) {
                stateNode.x = node.x;
                stateNode.y = node.y;
                Blueprint.saveCurrentBlueprintData();
            }
        });
    },
    
    // 设置节点单击和双击事件
    setupNodeClickAndDoubleClick() {
        let lastClickNodeId = null;
        let lastClickTime = 0;
        let clickTimer = null;
        const DOUBLE_CLICK_DELAY = 300;
        
        // 监听节点点击，检测双击
        this.editor.on('nodeselect', (node) => {
            const currentTime = Date.now();
            const nodeId = node.id;
            
            // 清除之前的定时器
            if (clickTimer) {
                clearTimeout(clickTimer);
                clickTimer = null;
            }
            
            // 检查是否是快速双击
            if (lastClickNodeId === nodeId && (currentTime - lastClickTime) < DOUBLE_CLICK_DELAY) {
                // 双击 - 执行节点链
                this.executeNodeChain(nodeId);
                lastClickNodeId = null;
                lastClickTime = 0;
            } else {
                // 单击 - 延迟显示详情（等待可能的双击）
                lastClickNodeId = nodeId;
                lastClickTime = currentTime;
                
                clickTimer = setTimeout(() => {
                    this.showNodeDetails(nodeId);
                    clickTimer = null;
                }, DOUBLE_CLICK_DELAY);
            }
        });
    },
    
    // 从 State 加载节点
    loadNodesFromState() {
        console.log('NetworkEditor: 开始加载节点', State.editNodes.length);
        
        if (!this.editor) {
            console.error('NetworkEditor: editor 未初始化');
            return;
        }
        
        // 清空现有节点
        this.editor.clear();
        
        State.editNodes.forEach((nodeData, index) => {
            console.log(`NetworkEditor: 创建节点 ${index + 1}/${State.editNodes.length}`, nodeData);
            const node = this.createNodeFromData(nodeData);
            if (!node) {
                console.warn('NetworkEditor: 节点创建失败', nodeData);
            }
        });
        
        console.log('NetworkEditor: 节点加载完成，开始创建连接');
        
        // 根据 nextTaskId 创建连接
        this.updateEdgesFromNextTaskIds();
    },
    
    // 从数据创建节点
    createNodeFromData(nodeData) {
        if (!this.editor) return null;
        
        const tool = nodeData.tool;
        if (!tool) return null;
        
        // 确保位置是有效的数字
        const nodeX = typeof nodeData.x === 'number' ? nodeData.x : (nodeData.x || 0);
        const nodeY = typeof nodeData.y === 'number' ? nodeData.y : (nodeData.y || 0);
        
        // 创建节点标签
        const label = this.createNodeLabel(
            tool.name,
            nodeData.id,
            nodeData.status || 'pending',
            nodeData.executionTime || null
        );
        
        // 创建 Graph 节点数据（卡片样式：稍大一些）
        const graphNode = {
            id: nodeData.id,
            x: nodeX,
            y: nodeY,
            width: 220,
            height: 130,
            data: {
                tool: tool,
                arguments: nodeData.arguments || {},
                nextTaskId: nodeData.nextTaskId || null,
                status: nodeData.status || 'pending',
                executionTime: nodeData.executionTime || null,
                title: label
            }
        };
        
        // 添加到 Graph 编辑器
        const node = this.editor.addNode(graphNode);
        
        return node;
    },
    
    // 设置容器尺寸
    setupContainerSize(container) {
        const visualization = container.parentElement;
        if (visualization) {
            const visWidth = visualization.offsetWidth || visualization.clientWidth;
            const visHeight = visualization.offsetHeight || visualization.clientHeight;
            
            if (container.offsetWidth === 0 || container.offsetHeight === 0) {
                if (visWidth > 0 && visHeight > 0) {
                    container.style.width = visWidth + 'px';
                    container.style.height = visHeight + 'px';
                } else {
                    const windowWidth = window.innerWidth - SIDEBAR_WIDTH;
                    const windowHeight = window.innerHeight - HEADER_HEIGHT;
                    container.style.width = Math.max(windowWidth, DEFAULT_CONTAINER_WIDTH) + 'px';
                    container.style.height = Math.max(windowHeight, DEFAULT_CONTAINER_HEIGHT) + 'px';
                }
            }
        }
    },
    
    // 创建工具节点（带参数）
    createToolNodeWithArgs(tool, x, y, arguments = {}) {
        if (!this.editor) {
            this.init();
            setTimeout(() => {
                this.createToolNodeWithArgs(tool, x, y, arguments);
            }, 100);
            return;
        }
        
        if (!State.blueprints[State.currentBlueprintId]) {
            Blueprint.createNewBlueprint('默认蓝图');
        }
        
        let nodeX, nodeY;
        if (x !== undefined && y !== undefined) {
            nodeX = x;
            nodeY = y;
        } else {
            const cols = Math.ceil(Math.sqrt(State.editNodes.length + 1));
            const index = State.editNodes.length;
            const row = Math.floor(index / cols);
            const col = index % cols;
            nodeX = GRID_START_X + col * GRID_SPACING_X;
            nodeY = GRID_START_Y + row * GRID_SPACING_Y;
        }
        
        const index = State.editNodes.length;
        const nodeId = String(index).padStart(6, '0');
        
        // 创建 State 节点数据
        const visNode = {
            id: nodeId,
            x: nodeX,
            y: nodeY,
            tool: tool,
            arguments: arguments,
            nextTaskId: null,
            status: 'pending',
            executionTime: null
        };
        
        State.editNodes.push(visNode);
        
        // 创建 Graph 节点
        const graphNode = this.createNodeFromData(visNode);
        
        Blueprint.saveCurrentBlueprintData();
        
        // 刷新当前显示的详情（如果有的话）
        // 因为新节点可能影响"下一个任务 ID"的可选列表
        this.refreshCurrentNodeDetails();
        
        return graphNode;
    },
    
    // 创建工具节点（调用带参数版本）
    createToolNode(tool, x, y) {
        this.createToolNodeWithArgs(tool, x, y, {});
    },
    
    // 切换新建任务前显示配置窗口的开关
    toggleConfigOnCreate(enabled) {
        State.showConfigOnCreate = enabled;
    },
    
    // 显示拖拽时的配置面板
    showDragConfigPanel(tool, x, y) {
        const inputSchema = tool.inputSchema;
        
        const overlay = document.createElement('div');
        overlay.className = 'config-panel-overlay';
        overlay.id = 'dragConfigOverlay';
        overlay.onclick = () => this.closeDragConfigPanel();
        
        const panel = document.createElement('div');
        panel.className = 'config-panel';
        panel.onclick = (e) => e.stopPropagation();
        
        let formHTML = '';
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            
            if (paramFields.length > 0) {
                paramFields.forEach(field => {
                    const indent = field.key.split('.').length - 1;
                    const indentStyle = indent > 0 ? `margin-left: ${indent * 20}px;` : '';
                    
                    formHTML += `
                        <div class="config-form-group" style="${indentStyle}">
                            <label class="config-form-label">${field.key}${field.isRequired ? ' <span style="color: #ef4444;">*</span>' : ''}</label>
                            <input type="text" class="config-form-input" 
                                   id="drag_config_${field.key.replace(/\./g, '_')}" 
                                   value="" 
                                   placeholder="${field.description || ''}">
                            ${field.description ? `<div style="font-size: 12px; color: #6b7280; margin-top: 4px;">${field.description}</div>` : ''}
                        </div>
                    `;
                });
            } else {
                formHTML = '<div class="config-form-group">此工具无需配置参数</div>';
            }
        } else {
            formHTML = '<div class="config-form-group">此工具无需配置参数</div>';
        }
        
        panel.innerHTML = `
            <div class="config-panel-header">配置: ${tool.name}</div>
            <div class="config-panel-body">
                ${formHTML}
            </div>
            <div style="display: flex; gap: 8px;">
                <button class="btn btn-success" onclick="NetworkEditor.confirmDragConfig()">确认创建</button>
                <button class="btn btn-primary" onclick="NetworkEditor.closeDragConfigPanel()">取消</button>
            </div>
        `;
        
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        
        // 保存待创建的节点数据
        State.pendingNodeData = {
            tool: tool,
            x: x,
            y: y
        };
    },
    
    // 确认拖拽配置并创建节点
    confirmDragConfig() {
        if (!State.pendingNodeData) {
            this.closeDragConfigPanel();
            return;
        }
        
        const tool = State.pendingNodeData.tool;
        const inputSchema = tool.inputSchema;
        const arguments = {};
        
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            
            paramFields.forEach(field => {
                const inputId = `drag_config_${field.key.replace(/\./g, '_')}`;
                const input = document.getElementById(inputId);
                if (input) {
                    this.setNestedValue(arguments, field.key, input.value);
                }
            });
        }
        
        this.createToolNodeWithArgs(tool, State.pendingNodeData.x, State.pendingNodeData.y, arguments);
        
        State.pendingNodeData = null;
        this.closeDragConfigPanel();
    },
    
    // 关闭拖拽配置面板
    closeDragConfigPanel() {
        const overlay = document.getElementById('dragConfigOverlay');
        if (overlay) {
            overlay.remove();
        }
        State.pendingNodeData = null;
    },
    
    // 显示节点配置面板
    showNodeConfigPanel(nodeId) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node || !node.tool) return;
        
        State.currentNodeConfig = node;
        const tool = node.tool;
        const inputSchema = tool.inputSchema;
        
        const overlay = document.createElement('div');
        overlay.className = 'config-panel-overlay';
        overlay.onclick = () => this.closeConfigPanel();
        
        const panel = document.createElement('div');
        panel.className = 'config-panel';
        panel.onclick = (e) => e.stopPropagation();
        
        let formHTML = '';
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            
            if (paramFields.length > 0) {
                paramFields.forEach(field => {
                    const value = this.getNestedValue(node.arguments, field.key);
                    const indent = field.key.split('.').length - 1;
                    const indentStyle = indent > 0 ? `margin-left: ${indent * 20}px;` : '';
                    
                    formHTML += `
                        <div class="config-form-group" style="${indentStyle}">
                            <label class="config-form-label">${field.key}${field.isRequired ? ' *' : ''}</label>
                            <input type="text" class="config-form-input" 
                                   id="config_${field.key.replace(/\./g, '_')}" 
                                   value="${value}" 
                                   placeholder="${field.description || ''}">
                            ${field.description ? `<div style="font-size: 12px; color: #6b7280; margin-top: 4px;">${field.description}</div>` : ''}
                        </div>
                    `;
                });
            } else {
                formHTML = '<div class="config-form-group">此工具无需配置参数</div>';
            }
        } else {
            formHTML = '<div class="config-form-group">此工具无需配置参数</div>';
        }
        
        panel.innerHTML = `
            <div class="config-panel-header">配置: ${tool.name}</div>
            <div class="config-panel-body">
                ${formHTML}
            </div>
            <div style="display: flex; gap: 8px;">
                <button class="btn btn-success" onclick="NetworkEditor.saveNodeConfig()">保存</button>
                <button class="btn btn-primary" onclick="NetworkEditor.closeConfigPanel()">取消</button>
            </div>
        `;
        
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
    },
    
    // 保存节点配置
    saveNodeConfig() {
        if (!State.currentNodeConfig) return;
        
        const tool = State.currentNodeConfig.tool;
        const inputSchema = tool.inputSchema;
        
        if (inputSchema && inputSchema.properties) {
            if (!State.currentNodeConfig.arguments || typeof State.currentNodeConfig.arguments !== 'object') {
                State.currentNodeConfig.arguments = {};
            }
            
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            
            paramFields.forEach(field => {
                const inputId = `config_${field.key.replace(/\./g, '_')}`;
                const input = document.getElementById(inputId);
                if (input) {
                    this.setNestedValue(State.currentNodeConfig.arguments, field.key, input.value);
                }
            });
        }
        
        const node = State.editNodes.find(n => n.id === State.currentNodeConfig.id);
        if (node) {
            this.updateNodeLabel(State.currentNodeConfig.id, null);
            Blueprint.saveCurrentBlueprintData();
        }
        
        this.closeConfigPanel();
    },
    
    // 关闭配置面板
    closeConfigPanel() {
        const overlay = document.querySelector('.config-panel-overlay');
        if (overlay) {
            overlay.remove();
        }
        State.currentNodeConfig = null;
    },
    
    // 显示右键菜单
    showContextMenu(x, y, targetId, type = 'node') {
        const menu = document.getElementById('contextMenu');
        if (!menu) return;
        
        // 保存目标ID和类型
        if (targetId) {
            menu.setAttribute('data-target-id', targetId);
            menu.setAttribute('data-target-type', type);
            if (type === 'node') {
                State.contextMenuNodeId = targetId;
                State.contextMenuEdgeId = null;
            } else {
                State.contextMenuEdgeId = targetId;
                State.contextMenuNodeId = null;
            }
        }
        
        // 根据类型显示不同的菜单项
        const configItem = menu.querySelector('[data-action="config"]');
        const deleteItem = menu.querySelector('[data-action="delete"]');
        
        if (type === 'edge') {
            // 连接线菜单：隐藏配置，只显示删除
            if (configItem) configItem.style.display = 'none';
            if (deleteItem) {
                deleteItem.style.display = 'block';
                deleteItem.textContent = '删除连接';
            }
        } else {
            // 节点菜单：显示配置和删除
            if (configItem) configItem.style.display = 'block';
            if (deleteItem) {
                deleteItem.style.display = 'block';
                deleteItem.textContent = '删除节点';
            }
        }
        
        menu.style.display = 'block';
        menu.style.left = x + 'px';
        menu.style.top = y + 'px';
        
        setTimeout(() => {
            const rect = menu.getBoundingClientRect();
            if (rect.right > window.innerWidth) {
                menu.style.left = (window.innerWidth - rect.width - 10) + 'px';
            }
            if (rect.bottom > window.innerHeight) {
                menu.style.top = (window.innerHeight - rect.height - 10) + 'px';
            }
        }, 0);
    },
    
    // 隐藏右键菜单
    hideContextMenu() {
        const menu = document.getElementById('contextMenu');
        if (menu) {
            menu.style.display = 'none';
            menu.removeAttribute('data-target-id');
            menu.removeAttribute('data-target-type');
        }
        State.contextMenuNodeId = null;
        State.contextMenuEdgeId = null;
    },
    
    // 显示工具选择菜单（空白处右键）
    showToolsMenu(x, y, canvasX, canvasY) {
        // 隐藏其他菜单
        this.hideContextMenu();
        this.hideToolsMenu();
        
        // 创建工具菜单
        const menu = document.createElement('div');
        menu.id = 'toolsMenu';
        menu.className = 'context-menu';
        menu.style.display = 'block';
        menu.style.left = x + 'px';
        menu.style.top = y + 'px';
        menu.style.zIndex = '10000';
        menu.style.background = '#ffffff';
        menu.style.overflow = 'visible';
        menu.style.width = '320px';
        menu.style.minWidth = '320px';
        
        // 保存画布坐标
        menu.setAttribute('data-canvas-x', canvasX);
        menu.setAttribute('data-canvas-y', canvasY);
        
        // 添加搜索框
        const searchBox = document.createElement('div');
        searchBox.style.padding = '8px';
        searchBox.style.borderBottom = '1px solid #e5e7eb';
        searchBox.style.position = 'sticky';
        searchBox.style.top = '0';
        searchBox.style.background = '#ffffff';
        searchBox.style.zIndex = '1';
        
        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.id = 'toolsMenuSearch';
        searchInput.placeholder = '搜索工具...';
        searchInput.style.cssText = 'width: 100%; padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 4px; font-size: 13px; box-sizing: border-box;';
        searchInput.oninput = (e) => this.filterToolsMenu(e.target.value);
        
        searchBox.appendChild(searchInput);
        menu.appendChild(searchBox);
        
        // 创建工具列表容器
        const toolsListContainer = document.createElement('div');
        toolsListContainer.style.cssText = 'max-height: 350px; overflow-y: auto; overflow-x: hidden;';
        
        // 添加工具列表
        const toolsList = State.filteredToolsList.length > 0 ? State.filteredToolsList : State.toolsList;
        
        if (toolsList.length === 0) {
            const emptyItem = document.createElement('div');
            emptyItem.style.padding = '12px 16px';
            emptyItem.style.color = '#9ca3af';
            emptyItem.style.fontSize = '13px';
            emptyItem.textContent = '没有可用的工具';
            toolsListContainer.appendChild(emptyItem);
        } else {
            toolsList.forEach(tool => {
                const item = document.createElement('div');
                item.className = 'context-menu-item tools-menu-item';
                item.setAttribute('data-tool-name', tool.name.toLowerCase());
                item.style.whiteSpace = 'normal';
                item.style.maxWidth = '300px';
                item.style.overflow = 'hidden';
                
                const nameDiv = document.createElement('div');
                nameDiv.style.cssText = 'font-weight: 600; margin-bottom: 4px;';
                nameDiv.textContent = tool.name;
                
                const descDiv = document.createElement('div');
                descDiv.style.cssText = 'font-size: 12px; color: #6b7280;';
                descDiv.textContent = tool.description || '';
                
                item.appendChild(nameDiv);
                item.appendChild(descDiv);
                
                item.onclick = () => {
                    this.createToolNodeAtPosition(tool, canvasX, canvasY);
                    this.hideToolsMenu();
                };
                
                toolsListContainer.appendChild(item);
            });
        }
        
        menu.appendChild(toolsListContainer);
        document.body.appendChild(menu);
        
        // 调整位置避免超出屏幕
        setTimeout(() => {
            const rect = menu.getBoundingClientRect();
            if (rect.right > window.innerWidth) {
                menu.style.left = (window.innerWidth - rect.width - 10) + 'px';
            }
            if (rect.bottom > window.innerHeight) {
                menu.style.top = (window.innerHeight - rect.height - 10) + 'px';
            }
        }, 0);
        
        // 聚焦搜索框
        setTimeout(() => {
            const searchInput = document.getElementById('toolsMenuSearch');
            if (searchInput) {
                searchInput.focus();
            }
        }, 100);
    },
    
    // 隐藏工具菜单
    hideToolsMenu() {
        const menu = document.getElementById('toolsMenu');
        if (menu) {
            menu.remove();
        }
    },
    
    // 过滤工具菜单
    filterToolsMenu(searchText) {
        const items = document.querySelectorAll('.tools-menu-item');
        const search = searchText.toLowerCase();
        let visibleCount = 0;
        
        items.forEach(item => {
            const toolName = item.getAttribute('data-tool-name');
            if (toolName && toolName.includes(search)) {
                item.style.display = 'block';
                visibleCount++;
            } else {
                item.style.display = 'none';
            }
        });
        
        // 检查是否有空状态提示
        let emptyState = document.getElementById('toolsMenuEmptyState');
        
        if (visibleCount === 0 && search.trim() !== '') {
            // 没有搜索结果，显示空状态
            if (!emptyState) {
                emptyState = document.createElement('div');
                emptyState.id = 'toolsMenuEmptyState';
                emptyState.style.cssText = 'padding: 20px 16px; text-align: center; color: #9ca3af; font-size: 13px;';
                emptyState.textContent = '未搜索到工具';
                
                const toolsListContainer = document.querySelector('#toolsMenu > div:last-child');
                if (toolsListContainer) {
                    toolsListContainer.appendChild(emptyState);
                }
            } else {
                emptyState.style.display = 'block';
            }
        } else {
            // 有搜索结果或搜索框为空，隐藏空状态
            if (emptyState) {
                emptyState.style.display = 'none';
            }
        }
    },
    
    // 在指定位置创建工具节点
    createToolNodeAtPosition(tool, x, y) {
        // 保存待创建的节点数据
        State.pendingNodeData = {
            tool: tool,
            x: x,
            y: y
        };
        
        // 根据开关决定是否显示配置窗口
        if (State.showConfigOnCreate) {
            this.showDragConfigPanel(tool, x, y);
        } else {
            this.createToolNodeWithArgs(tool, x, y, {});
        }
    },
    
    // 处理右键菜单操作
    handleContextMenuAction(action, targetId) {
        const menu = document.getElementById('contextMenu');
        const type = menu ? menu.getAttribute('data-target-type') : 'node';
        const actualTargetId = targetId || (type === 'edge' ? State.contextMenuEdgeId : State.contextMenuNodeId);
        
        if (!actualTargetId) {
            console.error('无法获取目标ID');
            return;
        }
        
        this.hideContextMenu();
        
        if (type === 'edge') {
            // 处理连接线操作
            if (action === 'delete') {
                if (confirm('确定要删除这条连接吗？')) {
                    this.deleteEdge(actualTargetId);
                }
            }
        } else {
            // 处理节点操作
            if (action === 'delete') {
                if (confirm('确定要删除这个节点吗？')) {
                    this.deleteNode(actualTargetId);
                }
            } else if (action === 'config') {
                this.showNodeConfigPanel(actualTargetId);
            }
        }
    },
    
    // 刷新当前显示的详情（如果有的话）
    refreshCurrentNodeDetails() {
        if (State.selectedNodeId) {
            this.showNodeDetails(State.selectedNodeId);
        }
    },
    
    // 显示详情面板
    showNodeDetails(nodeId) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node || !node.tool) {
            this.hideNodeDetails();
            return;
        }
        
        const panel = document.getElementById('nodeDetailsContent');
        const header = document.querySelector('.node-details-header');
        if (!panel || !header) return;
        
        const tool = node.tool;
        const inputSchema = tool.inputSchema;
        
        header.innerHTML = `
            <div style="display: flex; width: 100%; justify-content: space-between; align-items: center;">
                <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #111827;">详情</h3>
                <button class="btn btn-danger" onclick="NetworkEditor.deleteNodeFromPanel('${nodeId}')" style="width: 40px; height: 30px; padding: 0; font-size: 13px;">删除</button>
            </div>
        `;
        
        let paramsHTML = '';
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            
            if (paramFields.length > 0) {
                paramFields.forEach(field => {
                    const value = this.getNestedValue(node.arguments, field.key);
                    const indent = field.key.split('.').length - 1;
                    const indentStyle = indent > 0 ? `margin-left: ${indent * 20}px;` : '';
                    
                    const isOptional = !field.isRequired;
                    const inputClass = isOptional ? 'node-detail-param-input-optional' : 'node-detail-param-input';
                    const groupStyle = isOptional ? `${indentStyle} opacity: 0.7;` : indentStyle;
                    
                    paramsHTML += `
                        <div class="node-detail-param-group" style="${groupStyle}">
                            <label class="node-detail-param-label">
                                ${field.key}${field.isRequired ? ' <span class="required">*</span>' : ' <span style="color: #9ca3af; font-size: 12px;">(可选)</span>'}
                            </label>
                            <input type="text" 
                                   class="${inputClass}" 
                                   id="detail_param_${nodeId}_${field.key.replace(/\./g, '_')}" 
                                   value="${value}" 
                                   placeholder="${field.description || ''}"
                                   data-node-id="${nodeId}"
                                   data-param-key="${field.key}">
                            ${field.description ? `<div class="node-detail-param-desc">${field.description}</div>` : ''}
                        </div>
                    `;
                });
            } else {
                paramsHTML = '<div class="node-detail-param-group">此工具无需配置参数</div>';
            }
        } else {
            paramsHTML = '<div class="node-detail-param-group">此工具无需配置参数</div>';
        }
        
        const availableNodeIds = State.editNodes
            .filter(n => n.id !== nodeId)
            .map(n => n.id)
            .sort();
        
        const nextTaskIdOptions = availableNodeIds.map(id => 
            `<option value="${id}" ${node.nextTaskId === id ? 'selected' : ''}>${id}</option>`
        ).join('');
        
        panel.innerHTML = `
            <div class="node-detail-section">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <div class="node-detail-section-title">下一个任务 ID</div>
                    <select class="node-detail-param-input" id="detail_nextTaskId_${nodeId}" data-node-id="${nodeId}" style="width: 150px; height: 30px; padding: 4px 8px; font-size: 13px;">
                        <option value="">无（不连接）</option>
                        ${nextTaskIdOptions}
                    </select>
                </div>
                <div class="node-detail-section-title">节点 ID</div>
                <div style="padding: 8px 12px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 14px; font-weight: 600; color: #667eea;">
                    ${nodeId}
                </div>
            </div>
            <div class="node-detail-section">
                <div class="node-detail-section-title">工具名称</div>
                <div style="padding: 8px 12px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 14px;">
                    ${tool.name}
                </div>
            </div>
            <div class="node-detail-section">
                <div class="node-detail-section-title">工具描述</div>
                <div style="padding: 8px 12px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 13px; color: #6b7280;">
                    ${tool.description || '无描述'}
                </div>
            </div>
            <div class="node-detail-section">
                <div class="node-detail-section-title">参数配置</div>
                ${paramsHTML}
            </div>
        `;
        
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            paramFields.forEach(field => {
                const inputId = `detail_param_${nodeId}_${field.key.replace(/\./g, '_')}`;
                const input = document.getElementById(inputId);
                if (input) {
                    input.addEventListener('blur', () => {
                        this.saveSingleParam(nodeId, field.key, input.value);
                    });
                    input.addEventListener('keypress', (e) => {
                        if (e.key === 'Enter') {
                            input.blur();
                        }
                    });
                }
            });
        }
        
        const nextTaskIdSelect = document.getElementById(`detail_nextTaskId_${nodeId}`);
        if (nextTaskIdSelect) {
            nextTaskIdSelect.addEventListener('change', () => {
                this.saveNextTaskId(nodeId, nextTaskIdSelect.value);
            });
        }
        
        const footer = document.getElementById('nodeDetailsFooter');
        const executeBtn = document.getElementById('nodeDetailsExecuteBtn');
        if (footer && executeBtn) {
            footer.style.display = 'flex';
            executeBtn.onclick = () => NetworkEditor.executeNodeTask(nodeId);
        }
        
        State.selectedNodeId = nodeId;
    },
    
    // 隐藏详情面板
    hideNodeDetails() {
        const panel = document.getElementById('nodeDetailsContent');
        const header = document.querySelector('.node-details-header');
        const footer = document.getElementById('nodeDetailsFooter');
        if (panel) {
            panel.innerHTML = '<div class="node-details-empty">请选择一个节点查看详情</div>';
        }
        if (header) {
            header.innerHTML = '<h3>详情</h3>';
        }
        if (footer) {
            footer.style.display = 'none';
        }
        State.selectedNodeId = null;
    },
    
    // 检查设置 nextTaskId 是否会产生循环
    checkCircularDependency(nodeId, newNextTaskId) {
        if (!newNextTaskId || newNextTaskId === '') {
            return false;
        }
        
        if (newNextTaskId === nodeId) {
            return true;
        }
        
        const visited = new Set();
        const checkPath = (currentId, targetId) => {
            if (currentId === targetId) {
                return true;
            }
            
            if (visited.has(currentId)) {
                return false;
            }
            
            visited.add(currentId);
            
            const currentNode = State.editNodes.find(n => n.id === currentId);
            if (!currentNode || !currentNode.nextTaskId) {
                return false;
            }
            
            return checkPath(currentNode.nextTaskId, targetId);
        };
        
        return checkPath(newNextTaskId, nodeId);
    },
    
    // 保存单个参数（实时保存）
    saveSingleParam(nodeId, paramKey, value) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node || !node.tool) return;
        
        if (!node.arguments || typeof node.arguments !== 'object') {
            node.arguments = {};
        }
        
        this.setNestedValue(node.arguments, paramKey, value);
        
        Blueprint.saveCurrentBlueprintData();
        
        UI.updateStatus(`参数 ${paramKey} 已保存`);
    },
    
    // 保存下一个任务ID（实时保存）
    saveNextTaskId(nodeId, nextTaskId) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node) return;
        
        if (nextTaskId && this.checkCircularDependency(nodeId, nextTaskId)) {
            alert('不能设置循环连接！');
            const select = document.getElementById(`detail_nextTaskId_${nodeId}`);
            if (select) {
                select.value = node.nextTaskId || '';
            }
            return;
        }
        
        node.nextTaskId = nextTaskId || null;
        
        this.updateEdgesFromNextTaskIds();
        
        Blueprint.saveCurrentBlueprintData();
        
        UI.updateStatus(`下一个任务 ID 已更新`);
    },
    
    // 更新节点标签（带状态）
    updateNodeLabel(nodeId, status = null, executionTime = null) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node || !node.tool) return;
        
        // 更新状态
        if (status !== null) {
            node.status = status;
        }
        
        // 更新执行时间（如果提供）
        if (executionTime !== null) {
            node.executionTime = executionTime;
        }
        
        // 更新 Graph 节点
        if (this.editor) {
            const graphNode = this.editor.nodes.get(nodeId);
            if (graphNode) {
                // 更新节点数据
                if (!graphNode.data) {
                    graphNode.data = {};
                }
                
                graphNode.data.status = node.status;
                graphNode.data.executionTime = node.executionTime;
                graphNode.data.title = this.createNodeLabel(
                    node.tool.name,
                    nodeId,
                    node.status,
                    node.executionTime
                );
                
                // 重新渲染节点
                this.editor.renderNode(graphNode);
            }
        }
    },
    
    // 根据 nextTaskId 更新所有边的连接关系
    updateEdgesFromNextTaskIds() {
        if (!this.editor) return;
        
        // 清除所有现有连接
        const edgesToRemove = Array.from(this.editor.edges.keys());
        edgesToRemove.forEach(edgeId => {
            this.editor.removeEdge(edgeId);
        });
        
        State.editEdges = [];
        
        // 根据 nextTaskId 创建连接
        State.editNodes.forEach(node => {
            if (node.nextTaskId) {
                const sourceNode = this.editor.nodes.get(node.id);
                const targetNode = this.editor.nodes.get(node.nextTaskId);
                
                if (sourceNode && targetNode) {
                    const edge = {
                        id: `edge_${node.id}_${node.nextTaskId}`,
                        source: node.id,
                        target: node.nextTaskId
                    };
                    
                    this.editor.addEdge(edge);
                    State.editEdges.push({
                        from: node.id,
                        to: node.nextTaskId,
                        id: edge.id
                    });
                }
            }
        });
    },
    
    // 从详情面板删除节点
    deleteNodeFromPanel(nodeId) {
        if (confirm('确定要删除这个节点吗？')) {
            this.deleteNode(nodeId);
            this.hideNodeDetails();
        }
    },
    
    // 获取节点的所有后续连接节点（按连接顺序，不包含起始节点）
    getConnectedNodes(nodeId) {
        const connectedNodes = [];
        const visited = new Set([nodeId]);
        
        const queue = [nodeId];
        
        while (queue.length > 0) {
            const currentId = queue.shift();
            
            const currentNode = State.editNodes.find(n => n.id === currentId);
            if (currentNode && currentNode.nextTaskId) {
                const nextId = currentNode.nextTaskId;
                if (!visited.has(nextId)) {
                    visited.add(nextId);
                    connectedNodes.push(nextId);
                    queue.push(nextId);
                }
            }
        }
        
        return connectedNodes;
    },
    
    // 重置所有节点状态
    resetAllNodesStatus() {
        State.editNodes.forEach(node => {
            node.status = 'pending';
            node.executionTime = null;
            node.startTime = null;
            this.updateNodeLabel(node.id, 'pending', null);
        });
    },
    
    // 按连接顺序执行节点链
    async executeNodeChain(startNodeId) {
        const nodeChain = [startNodeId, ...this.getConnectedNodes(startNodeId)];
        
        if (nodeChain.length === 0) {
            alert('没有可执行的节点');
            return;
        }
        
        if (!confirm(`确定要从节点 "${startNodeId}" 开始执行 ${nodeChain.length} 个任务吗？`)) {
            return;
        }
        
        // 执行前重置所有节点状态
        this.resetAllNodesStatus();
        
        for (let i = 0; i < nodeChain.length; i++) {
            const nodeId = nodeChain[i];
            const node = State.editNodes.find(n => n.id === nodeId);
            
            if (!node || !node.tool) {
                UI.updateStatus(`跳过节点 ${nodeId}: 节点不存在或未配置工具`);
                continue;
            }
            
            try {
                UI.updateStatus(`执行任务 [${i + 1}/${nodeChain.length}]: ${node.tool.name}...`);
                
                const startTime = Date.now();
                node.startTime = startTime;
                
                this.updateNodeLabel(nodeId, 'running');
                
                // 清理参数，移除空值的可选参数
                const cleanedArgs = this.cleanArguments(node.arguments || {}, node.tool);
                
                const record = {
                    tool_name: node.tool.name,
                    arguments: cleanedArgs,
                    timestamp: new Date().toISOString()
                };
                
                const response = await fetch(`${API_BASE_URL}/api/replay`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        record_id: nodeId,
                        record: record
                    })
                });
                
                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`HTTP error! status: ${response.status}, ${errorText}`);
                }
                
                const result = await response.json();
                
                const executionTime = Date.now() - startTime;
                node.executionTime = executionTime;
                
                if (result.success) {
                    this.updateNodeLabel(nodeId, 'success', executionTime);
                    UI.updateStatus(`任务执行成功 [${i + 1}/${nodeChain.length}]: ${node.tool.name}`);
                    
                    if (State.selectedNodeId === nodeId) {
                        this.showNodeDetails(nodeId);
                    }
                } else {
                    this.updateNodeLabel(nodeId, 'error', executionTime);
                    const errorMsg = result.error || 'Unknown error';
                    UI.updateStatus(`任务执行失败 [${i + 1}/${nodeChain.length}]: ${errorMsg}`);
                    UI.addError(`任务执行失败 [${i + 1}/${nodeChain.length}]: ${node.tool.name}`, JSON.stringify(result, null, 2));
                    
                    if (State.selectedNodeId === nodeId) {
                        this.showNodeDetails(nodeId);
                    }
                    
                    if (!confirm('执行失败，是否继续执行后续节点？')) {
                        break;
                    }
                }
                
                if (i < nodeChain.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, REPLAY_DELAY_MS));
                }
            } catch (error) {
                console.error('执行任务失败:', error);
                const executionTime = node.startTime ? Date.now() - node.startTime : null;
                if (executionTime !== null) {
                    node.executionTime = executionTime;
                }
                this.updateNodeLabel(nodeId, 'error', executionTime);
                const errorMsg = error.message || String(error);
                UI.updateStatus(`任务执行失败 [${i + 1}/${nodeChain.length}]: ${errorMsg}`);
                UI.addError(`任务执行失败 [${i + 1}/${nodeChain.length}]: ${node.tool.name}`, error.stack || errorMsg);
                
                if (State.selectedNodeId === nodeId) {
                    this.showNodeDetails(nodeId);
                }
                
                if (!confirm('执行失败，是否继续执行后续节点？')) {
                    break;
                }
            }
        }
        
        UI.updateStatus('节点链执行完成');
        UI.showMessage('节点链执行完成', 'success');
    },
    
    // 执行单个节点任务
    async executeNodeTask(nodeId) {
        const node = State.editNodes.find(n => n.id === nodeId);
        if (!node || !node.tool) {
            alert('节点不存在或未配置工具');
            return;
        }
        
        const tool = node.tool;
        const inputSchema = tool.inputSchema;
        let hasRequiredParams = true;
        
        if (inputSchema && inputSchema.properties) {
            const paramFields = this.processParamSchema(inputSchema, '', inputSchema.required || []);
            const requiredFields = paramFields.filter(field => field.isRequired);
            
            for (const field of requiredFields) {
                const value = this.getNestedValue(node.arguments, field.key);
                if (!value || (typeof value === 'string' && value.trim() === '')) {
                    hasRequiredParams = false;
                    break;
                }
            }
        }
        
        if (!hasRequiredParams) {
            if (confirm('节点参数未完整配置，是否先配置参数？')) {
                this.showNodeConfigPanel(nodeId);
                return;
            }
        }
        
        try {
            UI.updateStatus(`执行任务: ${tool.name}...`);
            
            const startTime = Date.now();
            node.startTime = startTime;
            
            this.updateNodeLabel(nodeId, 'running');
            
            // 清理参数，移除空值的可选参数
            const cleanedArgs = this.cleanArguments(node.arguments || {}, tool);
            
            const record = {
                tool_name: tool.name,
                arguments: cleanedArgs,
                timestamp: new Date().toISOString()
            };
            
            const response = await fetch(`${API_BASE_URL}/api/replay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    record_id: nodeId,
                    record: record
                })
            });
            
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP error! status: ${response.status}, ${errorText}`);
            }
            
            const result = await response.json();
            
            const executionTime = Date.now() - startTime;
            node.executionTime = executionTime;
            
            if (result.success) {
                this.updateNodeLabel(nodeId, 'success', executionTime);
                UI.updateStatus(`任务执行成功: ${tool.name}`);
                UI.showMessage(`任务执行成功: ${tool.name}`, 'success');
            } else {
                this.updateNodeLabel(nodeId, 'error', executionTime);
                const errorMsg = result.error || 'Unknown error';
                UI.updateStatus(`任务执行失败: ${errorMsg}`);
                UI.addError(`任务执行失败: ${node.tool.name}`, JSON.stringify(result, null, 2));
            }
            
            if (State.selectedNodeId === nodeId) {
                this.showNodeDetails(nodeId);
            }
            
            if (result.success && node.nextTaskId) {
                await new Promise(resolve => setTimeout(resolve, REPLAY_DELAY_MS));
                await this.executeNodeTask(node.nextTaskId);
            }
        } catch (error) {
            console.error('执行任务失败:', error);
            this.updateNodeLabel(nodeId, 'error');
            const errorMsg = error.message || String(error);
            UI.updateStatus(`任务执行失败: ${errorMsg}`);
            UI.addError(`任务执行失败: ${tool.name}`, error.stack || errorMsg);
            
            if (State.selectedNodeId === nodeId) {
                this.showNodeDetails(nodeId);
            }
        }
    },
    
    // 删除节点
    deleteNode(nodeId) {
        const nodeIndex = State.editNodes.findIndex(n => n.id === nodeId);
        if (nodeIndex === -1) {
            console.error('节点不存在:', nodeId);
            return;
        }
        
        State.editNodes.forEach(node => {
            if (node.nextTaskId === nodeId) {
                node.nextTaskId = null;
            }
        });
        
        State.editNodes.splice(nodeIndex, 1);
        
        // 从 Graph 编辑器中删除节点
        if (this.editor) {
            this.editor.removeNode(nodeId);
        }
        
        this.updateEdgesFromNextTaskIds();
        
        Blueprint.saveCurrentBlueprintData();
        UI.updateStatus(`节点已删除: ${nodeId}`);
        
        // 刷新当前显示的详情（如果有的话）
        // 因为删除节点可能影响"下一个任务 ID"的可选列表
        this.refreshCurrentNodeDetails();
    },
    
    // 删除连接线
    deleteEdge(edgeId) {
        if (!this.editor) return;
        
        const edge = this.editor.edges.get(edgeId);
        if (!edge) {
            console.error('连接线不存在:', edgeId);
            return;
        }
        
        // 更新源节点的 nextTaskId
        const sourceNode = State.editNodes.find(n => n.id === edge.source);
        if (sourceNode && sourceNode.nextTaskId === edge.target) {
            sourceNode.nextTaskId = null;
        }
        
        // 从 Graph 编辑器中删除连接线
        this.editor.removeEdge(edgeId);
        
        // 更新 State 中的边
        State.editEdges = State.editEdges.filter(e => e.id !== edgeId);
        
        Blueprint.saveCurrentBlueprintData();
        UI.updateStatus(`连接已删除`);
    },
    
    // 快速选择下一个/上一个节点 (Tab 键)
    selectNextNode(reverse = false) {
        if (State.editNodes.length === 0) return;
        
        const nodeIds = State.editNodes.map(n => n.id).sort();
        let currentIndex = -1;
        
        if (State.selectedNodeId) {
            currentIndex = nodeIds.indexOf(State.selectedNodeId);
        }
        
        let nextIndex;
        if (reverse) {
            // Shift+Tab: 选择上一个
            nextIndex = currentIndex <= 0 ? nodeIds.length - 1 : currentIndex - 1;
        } else {
            // Tab: 选择下一个
            nextIndex = currentIndex >= nodeIds.length - 1 ? 0 : currentIndex + 1;
        }
        
        const nextNodeId = nodeIds[nextIndex];
        
        // 选择节点
        if (this.editor) {
            this.editor.selectNode(nextNodeId);
        }
        
        // 显示节点详情
        this.showNodeDetails(nextNodeId);
        
        UI.updateStatus(`已选择: ${nextNodeId}`);
    }
};
