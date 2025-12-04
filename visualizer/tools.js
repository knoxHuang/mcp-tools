// 工具管理模块
const Tools = {
    // 加载工具列表
    async loadToolsList() {
        try {
            UI.updateStatus('加载工具列表中...');
            const response = await fetch(`${API_BASE_URL}/api/tools`);
            
            if (!response.ok) {
                const errorText = await response.text();
                let errorMessage = `HTTP error! status: ${response.status}`;
                
                try {
                    const errorJson = JSON.parse(errorText);
                    if (errorJson.detail) {
                        errorMessage = errorJson.detail;
                    }
                } catch (e) {
                    if (errorText) {
                        errorMessage = errorText;
                    }
                }
                
                throw new Error(errorMessage);
            }
            
            State.toolsList = await response.json();
            State.filteredToolsList = [...State.toolsList];
            this.renderToolsList();
            UI.updateStatus(`已加载 ${State.toolsList.length} 个工具`);
        } catch (error) {
            console.error('加载工具列表失败:', error);
            const errorMsg = error.message || '未知错误';
            UI.updateStatus('加载失败: ' + errorMsg);
            
            const container = document.getElementById('toolsList');
            if (container) {
                container.innerHTML = `
                    <div class="error-message">
                        <div style="font-weight: 600; margin-bottom: 8px;">加载工具列表失败</div>
                        <div style="font-size: 13px; margin-bottom: 12px;">${errorMsg}</div>
                        <div style="font-size: 12px; color: #6b7280;">
                            <div>请确保：</div>
                            <div>1. MCP 服务器正在运行（http://localhost:9527/mcp）</div>
                            <div>2. 已执行 <code>npm run start:mcp-debug</code> 启动 MCP 服务器</div>
                            <div>3. 检查服务器日志查看详细错误信息</div>
                        </div>
                    </div>
                `;
            }
        }
    },

    // 过滤工具列表
    filterTools() {
        const searchInput = document.getElementById('toolsSearchInput');
        const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
        
        if (searchTerm === '') {
            State.filteredToolsList = State.toolsList;
        } else {
            State.filteredToolsList = State.toolsList.filter(tool => 
                tool.name.toLowerCase().includes(searchTerm) ||
                (tool.description && tool.description.toLowerCase().includes(searchTerm))
            );
        }
        
        this.renderToolsList();
    },

    // 渲染工具列表
    renderToolsList() {
        const container = document.getElementById('toolsList');
        if (!container) return;
        
        container.innerHTML = '';
        
        const toolsToRender = State.filteredToolsList.length > 0 ? State.filteredToolsList : State.toolsList;
        
        if (toolsToRender.length === 0) {
            container.innerHTML = '<div class="loading">没有找到工具</div>';
            return;
        }
        
        toolsToRender.forEach(tool => {
            const item = document.createElement('div');
            item.className = 'tool-item';
            item.draggable = true;
            item.style.cursor = 'grab';
            item.style.userSelect = 'none';
            
            // 拖拽开始
            item.addEventListener('dragstart', (e) => {
                State.draggedTool = tool;
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('text/plain', tool.name);
                item.style.opacity = '0.5';
            });
            
            // 拖拽结束
            item.addEventListener('dragend', () => {
                item.style.opacity = '1';
                State.draggedTool = null;
            });
            
            item.innerHTML = `
                <div class="tool-item-name">${tool.name}</div>
                <div class="tool-item-desc">${tool.description || '无描述'}</div>
            `;
            container.appendChild(item);
        });
    }
};

