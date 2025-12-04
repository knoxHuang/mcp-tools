// 蓝图管理模块
const Blueprint = {
    // 创建新蓝图
    createNewBlueprint(name) {
        const blueprintId = `blueprint_${State.blueprintCounter++}`;
        const blueprintName = name || `蓝图 ${State.blueprintCounter - 1}`;
        
        this.saveCurrentBlueprintData();
        
        State.blueprints[blueprintId] = {
            name: blueprintName,
            nodes: [],
            edges: [],
            saved: false
        };
        
        this.switchBlueprint(blueprintId);
        this.renderBlueprintTabs();
        UI.updateStatus(`已创建新蓝图: ${blueprintName}`);
    },

    // 切换蓝图
    switchBlueprint(blueprintId) {
        this.saveCurrentBlueprintData();
        
        State.currentBlueprintId = blueprintId;
        const blueprint = State.blueprints[blueprintId];
        
        if (!blueprint) {
            console.error('蓝图不存在:', blueprintId);
            return;
        }
        
        State.editNodes = blueprint.nodes.map(node => ({ ...node }));
        State.editEdges = blueprint.edges.map(edge => ({ ...edge }));
        
        // 重新初始化编辑器并加载节点
        if (NetworkEditor.editor) {
            // 清空现有节点（Graph 库会自动处理）
            NetworkEditor.loadNodesFromState();
        }
        
        this.renderBlueprintTabs();
        UI.updateStatus(`已切换到: ${blueprint.name}`);
    },

    // 保存当前蓝图数据到内存
    saveCurrentBlueprintData() {
        if (State.currentBlueprintId && State.blueprints[State.currentBlueprintId]) {
            // 从 Graph 编辑器同步节点位置
            if (NetworkEditor.editor) {
                NetworkEditor.editor.nodes.forEach((graphNode, nodeId) => {
                    const stateNode = State.editNodes.find(n => n.id === nodeId);
                    if (stateNode && graphNode.x !== undefined && graphNode.y !== undefined) {
                        stateNode.x = graphNode.x;
                        stateNode.y = graphNode.y;
                    }
                });
            }
            
            State.blueprints[State.currentBlueprintId].nodes = State.editNodes.map(node => ({
                id: node.id,
                x: node.x,
                y: node.y,
                tool: node.tool,
                arguments: node.arguments,
                nextTaskId: node.nextTaskId,
                status: node.status || 'pending',
                executionTime: node.executionTime || null
            }));
            State.blueprints[State.currentBlueprintId].edges = State.editEdges.map(edge => ({
                id: edge.id,
                from: edge.from,
                to: edge.to
            }));
            
            // 标记为未保存
            State.blueprints[State.currentBlueprintId].saved = false;
            this.renderBlueprintTabs();
        }
    },

    // 渲染蓝图标签页
    renderBlueprintTabs() {
        const container = document.getElementById('blueprintTabs');
        if (!container) return;
        
        container.innerHTML = '';
        
        Object.keys(State.blueprints).forEach(blueprintId => {
            const blueprint = State.blueprints[blueprintId];
            const isActive = blueprintId === State.currentBlueprintId;
            const unsavedMark = blueprint.saved === false ? ' *' : '';
            
            const tab = document.createElement('div');
            tab.className = `blueprint-tab-btn ${isActive ? 'active' : ''}`;
            tab.onclick = (e) => {
                if (e.target.classList.contains('blueprint-tab-close')) {
                    return;
                }
                this.switchBlueprint(blueprintId);
            };
            
            tab.innerHTML = `
                <span>${blueprint.name}${unsavedMark}</span>
                <span class="blueprint-tab-close" onclick="Blueprint.deleteBlueprint('${blueprintId}', event)">×</span>
            `;
            
            container.appendChild(tab);
        });
    },

    // 删除蓝图
    deleteBlueprint(blueprintId, event) {
        if (event) {
            event.stopPropagation();
        }
        
        if (Object.keys(State.blueprints).length <= 1) {
            alert('至少需要保留一个蓝图');
            return;
        }
        
        if (!confirm(`确定要删除蓝图 "${State.blueprints[blueprintId].name}" 吗？`)) {
            return;
        }
        
        if (blueprintId === State.currentBlueprintId) {
            const otherBlueprintId = Object.keys(State.blueprints).find(id => id !== blueprintId);
            if (otherBlueprintId) {
                this.switchBlueprint(otherBlueprintId);
            }
        }
        
        delete State.blueprints[blueprintId];
        this.renderBlueprintTabs();
        UI.updateStatus('蓝图已删除');
    },

    // 保存蓝图到文件
    async saveBlueprint() {
        const blueprint = State.blueprints[State.currentBlueprintId];
        if (!blueprint) {
            alert('当前蓝图不存在');
            return;
        }
        
        this.saveCurrentBlueprintData();
        
        if (State.editNodes.length === 0) {
            alert('请先添加工具节点');
            return;
        }
        
        // 使用当前蓝图名称，如果同名文件存在则直接覆盖
        const blueprintName = blueprint.name;
        
        try {
            UI.updateStatus('保存蓝图中...');
            
            const blueprintData = {
                name: blueprintName,
                nodes: State.editNodes.map(node => ({
                    id: node.id,
                    tool_name: node.tool.name,
                    arguments: node.arguments,
                    x: node.x,
                    y: node.y,
                    nextTaskId: node.nextTaskId || null
                })),
                edges: State.editEdges.map(edge => ({
                    from: edge.from,
                    to: edge.to
                }))
            };
            
            const response = await fetch(`${API_BASE_URL}/api/blueprint/save`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(blueprintData)
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            blueprint.saved = true;
            this.renderBlueprintTabs();
            UI.updateStatus(`蓝图已保存: ${result.filename}`);
            UI.showMessage(`蓝图已保存到 mcp_blueprint/${result.filename}`, 'success');
        } catch (error) {
            console.error('保存蓝图失败:', error);
            UI.updateStatus('保存失败: ' + error.message);
            alert('保存失败: ' + error.message);
        }
    },

    // 执行当前蓝图
    async executeCurrentBlueprint() {
        const blueprint = State.blueprints[State.currentBlueprintId];
        if (!blueprint) {
            alert('当前蓝图不存在');
            return;
        }
        
        this.saveCurrentBlueprintData();
        
        if (State.editNodes.length === 0) {
            alert('请先添加工具节点');
            return;
        }
        
        // 找到所有起始节点（没有其他节点指向它的节点）
        const hasIncomingEdge = new Set(State.editEdges.map(e => e.to));
        const startNodes = State.editNodes.filter(n => !hasIncomingEdge.has(n.id));
        
        if (startNodes.length === 0) {
            // 如果没有明确的起始节点，使用第一个节点
            startNodes.push(State.editNodes[0]);
        }
        
        // 确认执行
        if (!confirm(`确定要执行蓝图吗？将从 ${startNodes.length} 个起始节点开始执行。`)) {
            return;
        }
        
        try {
            UI.updateStatus('执行蓝图中...');
            
            // 重置所有节点状态
            State.editNodes.forEach(node => {
                node.label = `${node.tool.name}\nID: ${node.id}`;
            });
            if (State.editNodesDataSet) {
                State.editNodesDataSet.update(State.editNodes);
            }
            
            // 收集所有需要执行的节点（通过 nextTaskId 链）
            const executedNodes = new Set();
            let totalExecuted = 0;
            let totalFailed = 0;
            
            // 从每个起始节点开始执行
            for (const startNode of startNodes) {
                if (executedNodes.has(startNode.id)) {
                    continue; // 已经执行过
                }
                
                // 执行节点链
                let currentNodeId = startNode.id;
                while (currentNodeId && !executedNodes.has(currentNodeId)) {
                    const node = State.editNodes.find(n => n.id === currentNodeId);
                    if (!node || !node.tool) {
                        break;
                    }
                    
                    executedNodes.add(currentNodeId);
                    
                    // 记录开始时间
                    const startTime = Date.now();
                    node.startTime = startTime;
                    
                    // 更新节点状态为执行中
                    NetworkEditor.updateNodeLabel(currentNodeId, 'running');
                    
                    try {
                        UI.updateStatus(`执行任务 [${totalExecuted + totalFailed + 1}]: ${node.tool.name}...`);
                        
                        // 构建记录格式
                        // 清理参数，移除空值的可选参数
                        const cleanedArgs = NetworkEditor.cleanArguments(node.arguments || {}, node.tool);
                        
                        const record = {
                            tool_name: node.tool.name,
                            arguments: cleanedArgs,
                            timestamp: new Date().toISOString()
                        };
                        
                        // 调用执行 API
                        const response = await fetch(`${API_BASE_URL}/api/replay`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                record_id: currentNodeId,
                                record: record
                            })
                        });
                        
                        if (!response.ok) {
                            const errorText = await response.text();
                            throw new Error(`HTTP error! status: ${response.status}, ${errorText}`);
                        }
                        
                        const result = await response.json();
                        
                        // 计算执行时间
                        const executionTime = Date.now() - startTime;
                        node.executionTime = executionTime;
                        
                        if (result.success) {
                            NetworkEditor.updateNodeLabel(currentNodeId, 'success', executionTime);
                            totalExecuted++;
                            UI.updateStatus(`任务执行成功: ${node.tool.name}`);
                        } else {
                            NetworkEditor.updateNodeLabel(currentNodeId, 'error', executionTime);
                            totalFailed++;
                            const errorMsg = result.error || 'Unknown error';
                            UI.updateStatus(`任务执行失败: ${errorMsg}`);
                            UI.addError(`任务执行失败: ${node.tool.name}`, JSON.stringify(result, null, 2));
                            
                            // 遇到错误，停止执行该链
                            break;
                        }
                        
                        // 如果详情面板正在显示该节点，更新显示
                        if (State.selectedNodeId === currentNodeId) {
                            NetworkEditor.showNodeDetails(currentNodeId);
                        }
                        
                        // 移动到下一个节点
                        currentNodeId = node.nextTaskId || null;
                        
                        // 等待一小段时间再执行下一个
                        if (currentNodeId) {
                            await new Promise(resolve => setTimeout(resolve, REPLAY_DELAY_MS));
                        }
                    } catch (error) {
                        console.error('执行任务失败:', error);
                        // 如果有开始时间，计算执行时间
                        const executionTime = node.startTime ? Date.now() - node.startTime : null;
                        if (executionTime !== null) {
                            node.executionTime = executionTime;
                        }
                        NetworkEditor.updateNodeLabel(currentNodeId, 'error', executionTime);
                        totalFailed++;
                        const errorMsg = error.message || String(error);
                        UI.updateStatus(`任务执行失败: ${errorMsg}`);
                        UI.addError(`任务执行失败: ${node.tool.name}`, error.stack || errorMsg);
                        
                        // 如果详情面板正在显示该节点，更新显示
                        if (State.selectedNodeId === currentNodeId) {
                            NetworkEditor.showNodeDetails(currentNodeId);
                        }
                        
                        // 遇到错误，停止执行该链
                        break;
                    }
                }
            }
            
            // 显示执行结果
            if (totalFailed === 0) {
                UI.updateStatus(`蓝图执行完成: 成功执行 ${totalExecuted} 个任务`);
                UI.showMessage(`蓝图执行完成: 成功执行 ${totalExecuted} 个任务`, 'success');
            } else {
                UI.updateStatus(`蓝图执行完成: 成功 ${totalExecuted} 个，失败 ${totalFailed} 个`);
                UI.showMessage(`蓝图执行完成: 成功 ${totalExecuted} 个，失败 ${totalFailed} 个`, 'warning');
            }
        } catch (error) {
            console.error('执行蓝图失败:', error);
            UI.updateStatus('执行失败: ' + error.message);
            UI.showMessage('执行失败: ' + error.message, 'error');
        }
    },

    // 加载蓝图列表
    async loadBlueprintList() {
        try {
            UI.updateStatus('加载蓝图列表中...');
            
            const response = await fetch(`${API_BASE_URL}/api/blueprint/list`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const blueprints = await response.json();
            
            if (blueprints.length === 0) {
                alert('没有保存的蓝图\n\n蓝图保存在 mcp_blueprint 文件夹中');
                UI.updateStatus('没有保存的蓝图');
                return;
            }
            
            // 显示自定义选择弹窗
            this.showBlueprintSelectDialog(blueprints);
            
            UI.updateStatus('就绪');
        } catch (error) {
            console.error('加载蓝图列表失败:', error);
            UI.updateStatus('加载失败: ' + error.message);
            alert('加载蓝图列表失败: ' + error.message);
        }
    },

    // 显示蓝图选择弹窗
    showBlueprintSelectDialog(blueprints) {
        // 保存蓝图列表到临时变量，用于刷新
        this._dialogBlueprints = blueprints;
        
        // 创建遮罩层
        const overlay = document.createElement('div');
        overlay.className = 'config-panel-overlay';
        overlay.id = 'blueprintSelectOverlay';
        overlay.onclick = () => this.closeBlueprintSelectDialog();
        
        // 创建弹窗面板
        const panel = document.createElement('div');
        panel.className = 'config-panel';
        panel.id = 'blueprintSelectPanel';
        panel.style.cssText = 'width: 500px; max-height: 80vh; display: flex; flex-direction: column;';
        panel.onclick = (e) => e.stopPropagation();
        
        // 渲染弹窗内容
        this.renderBlueprintDialogContent(panel, blueprints);
        
        // 添加悬停样式
        const style = document.createElement('style');
        style.id = 'blueprintSelectStyle';
        style.textContent = `
            .blueprint-select-item:hover {
                background: #f3f4f6 !important;
                border-color: #667eea !important;
            }
            .blueprint-delete-btn:hover {
                background: #dc2626 !important;
            }
        `;
        document.head.appendChild(style);
        
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
    },
    
    // 渲染蓝图弹窗内容
    renderBlueprintDialogContent(panel, blueprints) {
        let listHTML = '';
        blueprints.forEach((bp, index) => {
            const name = bp.name || bp.filename;
            const nodeCount = bp.nodes ? bp.nodes.length : 0;
            const createdAt = bp.created_at ? new Date(bp.created_at).toLocaleString('zh-CN') : '未知';
            
            listHTML += `
                <div class="blueprint-select-item" style="padding: 12px 16px; border: 1px solid #e5e7eb; border-radius: 8px; margin-bottom: 8px; background: #fff;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                        <div style="font-weight: 600; color: #111827; font-size: 14px; word-break: break-all; cursor: pointer; flex: 1;" onclick="Blueprint.selectAndLoadBlueprint('${bp.filename}')">${name}</div>
                        <div style="display: flex; align-items: center; gap: 8px; margin-left: 8px;">
                            <div style="background: #667eea; color: white; padding: 2px 8px; border-radius: 12px; font-size: 12px; white-space: nowrap;">${nodeCount} 节点</div>
                            <button class="blueprint-delete-btn" onclick="event.stopPropagation(); Blueprint.deleteBlueprintFile('${bp.filename}')" style="background: #ef4444; color: white; border: none; padding: 4px 8px; border-radius: 4px; font-size: 12px; cursor: pointer;">删除</button>
                        </div>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; cursor: pointer;" onclick="Blueprint.selectAndLoadBlueprint('${bp.filename}')">
                        <div style="font-size: 12px; color: #6b7280; word-break: break-all;">${bp.filename}</div>
                        <div style="font-size: 12px; color: #9ca3af; white-space: nowrap; margin-left: 8px;">${createdAt}</div>
                    </div>
                </div>
            `;
        });
        
        if (blueprints.length === 0) {
            listHTML = '<div style="text-align: center; color: #9ca3af; padding: 20px;">没有保存的蓝图</div>';
        }
        
        panel.innerHTML = `
            <div class="config-panel-header" style="flex-shrink: 0;">选择蓝图 (${blueprints.length} 个)</div>
            <div class="config-panel-body" style="flex: 1; overflow-y: auto; padding: 16px;">
                ${listHTML}
            </div>
            <div style="flex-shrink: 0; padding: 16px; border-top: 1px solid #e5e7eb;">
                <button class="btn btn-primary" onclick="Blueprint.closeBlueprintSelectDialog()" style="width: 100%;">取消</button>
            </div>
        `;
    },
    
    // 删除蓝图文件
    async deleteBlueprintFile(filename) {
        if (!confirm(`确定要删除蓝图 "${filename}" 吗？此操作不可恢复。`)) {
            return;
        }
        
        try {
            const response = await fetch(`${API_BASE_URL}/api/blueprint/delete/${filename}`, {
                method: 'DELETE'
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            // 从列表中移除已删除的蓝图
            this._dialogBlueprints = this._dialogBlueprints.filter(bp => bp.filename !== filename);
            
            // 刷新弹窗内容
            const panel = document.getElementById('blueprintSelectPanel');
            if (panel) {
                this.renderBlueprintDialogContent(panel, this._dialogBlueprints);
            }
            
            UI.showMessage(`蓝图 "${filename}" 已删除`, 'success');
        } catch (error) {
            console.error('删除蓝图失败:', error);
            alert('删除蓝图失败: ' + error.message);
        }
    },
    
    // 关闭蓝图选择弹窗
    closeBlueprintSelectDialog() {
        const overlay = document.getElementById('blueprintSelectOverlay');
        if (overlay) {
            overlay.remove();
        }
        const style = document.getElementById('blueprintSelectStyle');
        if (style) {
            style.remove();
        }
    },
    
    // 选择并加载蓝图
    selectAndLoadBlueprint(filename) {
        this.closeBlueprintSelectDialog();
        this.loadBlueprint(filename);
    },

    // 加载蓝图（编辑模式）
    async loadBlueprint(filename) {
        try {
            UI.updateStatus('加载蓝图中...');
            const response = await fetch(`${API_BASE_URL}/api/blueprint/load/${filename}`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const blueprint = await response.json();
            
            // 清空当前节点
            State.editNodes = [];
            State.editEdges = [];
            
            // 加载节点
            for (const nodeData of blueprint.nodes) {
                const tool = State.toolsList.find(t => t.name === nodeData.tool_name);
                if (tool) {
                    const node = {
                        id: nodeData.id,
                        x: nodeData.x,
                        y: nodeData.y,
                        tool: tool,
                        arguments: nodeData.arguments || {},
                        nextTaskId: nodeData.nextTaskId || null,
                        status: 'pending',
                        executionTime: null
                    };
                    State.editNodes.push(node);
                } else {
                    console.warn(`加载蓝图: 工具 "${nodeData.tool_name}" 未找到，跳过节点 ${nodeData.id}`);
                }
            }
            
            // 重新初始化编辑器并加载节点
            if (NetworkEditor.editor) {
                NetworkEditor.loadNodesFromState();
            }
            
            // 更新当前蓝图信息
            const currentBlueprint = State.blueprints[State.currentBlueprintId];
            if (currentBlueprint) {
                currentBlueprint.name = blueprint.name;
                currentBlueprint.saved = true;
                this.renderBlueprintTabs();
            }
            
            UI.updateStatus(`蓝图已加载: ${blueprint.name}`);
        } catch (error) {
            console.error('加载蓝图失败:', error);
            UI.updateStatus('加载失败: ' + error.message);
            alert('加载失败: ' + error.message);
        }
    },
    
    // 保存所有未保存的蓝图
    async saveAllUnsavedBlueprints() {
        const unsavedBlueprints = Object.keys(State.blueprints).filter(
            blueprintId => State.blueprints[blueprintId].saved === false
        );
        
        if (unsavedBlueprints.length === 0) {
            return true;
        }
        
        try {
            for (const blueprintId of unsavedBlueprints) {
                // 切换到该蓝图并保存
                const originalBlueprintId = State.currentBlueprintId;
                State.currentBlueprintId = blueprintId;
                
                // 同步数据
                this.saveCurrentBlueprintData();
                
                // 保存到文件
                await this.saveBlueprint();
                
                // 恢复原来的蓝图
                State.currentBlueprintId = originalBlueprintId;
            }
            return true;
        } catch (error) {
            console.error('保存蓝图失败:', error);
            return false;
        }
    },
    
    // 检查是否有未保存的蓝图
    hasUnsavedBlueprints() {
        return Object.values(State.blueprints).some(bp => bp.saved === false);
    }
};

