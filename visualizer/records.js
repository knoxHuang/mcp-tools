// 记录管理模块
const Records = {
    // 加载所有记录
    async loadRecords() {
        try {
            UI.updateStatus('加载记录中...');
            const response = await fetch(`${API_BASE_URL}/api/records`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            State.records = await response.json();
            
            // 按时间排序（从旧到新）
            State.records.sort((a, b) => {
                const timeA = new Date(a.timestamp || 0);
                const timeB = new Date(b.timestamp || 0);
                return timeA - timeB;
            });

            this.renderRecordList();
            UI.updateStatus(`已加载 ${State.records.length} 条记录`);
            
            // 如果有记录，启用重播全部按钮
            if (State.records.length > 0) {
                const replayAllBtn = document.getElementById('replayAllBtn');
                if (replayAllBtn) {
                    replayAllBtn.disabled = false;
                }
            }
        } catch (error) {
            console.error('加载记录失败:', error);
            UI.updateStatus('加载失败: ' + error.message);
            const recordList = document.getElementById('recordList');
            if (recordList) {
                recordList.innerHTML = `<div class="error-message">加载失败: ${error.message}</div>`;
            }
        }
    },

    // 渲染记录列表
    renderRecordList() {
        const listContainer = document.getElementById('recordList');
        if (!listContainer) return;
        
        listContainer.innerHTML = '';

        State.records.forEach((record, index) => {
            const item = document.createElement('div');
            const recordId = record.id || index;
            item.className = `record-item ${record.success ? 'success' : 'error'}`;
            
            let isExpanded = false;
            let clickTimer = null;
            let lastClickTime = 0;
            
            // 单击/双击事件处理
            item.onclick = () => {
                const currentTime = Date.now();
                
                // 检查是否是快速双击
                if (currentTime - lastClickTime < CLICK_DELAY_MS) {
                    if (clickTimer) {
                        clearTimeout(clickTimer);
                        clickTimer = null;
                    }
                    // 双击事件：切换展开/折叠状态
                    isExpanded = !isExpanded;
                    
                    if (isExpanded) {
                        item.classList.add('expanded');
                        State.selectedRecordId = recordId;
                        // NetworkViewer 已移除
                        
                        const detailsDiv = item.querySelector('.record-details');
                        if (detailsDiv && !detailsDiv.hasAttribute('data-loaded')) {
                            this.renderRecordDetails(detailsDiv, record);
                            detailsDiv.setAttribute('data-loaded', 'true');
                        }
                    } else {
                        item.classList.remove('expanded');
                    }
                    
                    lastClickTime = 0;
                    return;
                }
                
                lastClickTime = currentTime;
                
                if (clickTimer) {
                    clearTimeout(clickTimer);
                }
                
                clickTimer = setTimeout(() => {
                    State.selectedRecordId = recordId;
                    // NetworkViewer 已移除
                    clickTimer = null;
                    lastClickTime = 0;
                }, CLICK_DELAY_MS);
            };

            const statusClass = record.success ? 'status-success' : 'status-error';
            const statusText = record.success ? '✓ 成功' : '✗ 错误';
            const toolName = record.tool_name || 'Unknown';
            const timestamp = record.timestamp ? new Date(record.timestamp).toLocaleString('zh-CN') : 'Unknown';

            item.innerHTML = `
                <div class="record-item-header">
                    <div class="record-item-title">${toolName}</div>
                    <div class="record-item-status ${statusClass}">${statusText}</div>
                </div>
                <div class="record-item-time">${timestamp}</div>
                <div class="record-item-tool">ID: ${record.id || index}</div>
                <div class="record-details"></div>
            `;

            listContainer.appendChild(item);
        });
    },

    // 渲染记录详情
    renderRecordDetails(container, record) {
        const recordId = record.id || State.records.indexOf(record);
        
        let html = `
            <div class="detail-section">
                <div class="detail-section-title">工具名称</div>
                <div class="detail-section-content">${record.tool_name || 'Unknown'}</div>
            </div>
            <div class="detail-section">
                <div class="detail-section-title">时间</div>
                <div class="detail-section-content">${record.timestamp || 'Unknown'}</div>
            </div>
            <div class="detail-section">
                <div class="detail-section-title">状态</div>
                <div class="detail-section-content">${record.success ? '✓ 成功' : '✗ 错误'}</div>
            </div>
            <div class="detail-section">
                <div class="detail-section-title">参数</div>
                <div class="detail-section-content">${JSON.stringify(record.arguments || {}, null, 2)}</div>
            </div>
        `;

        if (record.error) {
            html += `
                <div class="detail-section">
                    <div class="detail-section-title">错误信息</div>
                    <div class="detail-section-content">${JSON.stringify(record.error, null, 2)}</div>
                </div>
            `;
        }

        if (record.result) {
            const resultStr = JSON.stringify(record.result, null, 2);
            html += `
                <div class="detail-section">
                    <div class="detail-section-title">结果</div>
                    <div class="detail-section-content">${resultStr.substring(0, 1000)}${resultStr.length > 1000 ? '...' : ''}</div>
                </div>
            `;
        }

        html += `
            <button class="btn btn-success replay-btn" onclick="Records.replayRecord(${recordId})" ${State.isReplaying ? 'disabled' : ''}>
                ${State.isReplaying ? '重播中...' : '重播此记录'}
            </button>
        `;

        container.innerHTML = html;
    },

    // 重播单个记录
    async replayRecord(recordId) {
        if (State.isReplaying) {
            alert('正在重播中，请等待完成或点击停止');
            return;
        }

        const record = State.records.find(r => (r.id || State.records.indexOf(r)) === recordId);
        if (!record) {
            alert('记录不存在');
            return;
        }

        try {
            State.isReplaying = true;
            UI.updateReplayControls(true);
            UI.updateStatus(`重播中: ${record.tool_name}...`);

            // NetworkViewer 已移除

            const response = await fetch(`${API_BASE_URL}/api/replay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    record_id: recordId,
                    record: record
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP error! status: ${response.status}, ${errorText}`);
            }

            const result = await response.json();
            
            if (result.success) {
                // NetworkViewer 已移除
                this.updateRecordItemStatus(recordId, true);
                UI.updateStatus(`重播成功: ${record.tool_name}`);
                UI.showMessage('重播成功', 'success');
            } else {
                // NetworkViewer 已移除
                this.updateRecordItemStatus(recordId, false);
                UI.updateStatus(`重播失败: ${result.error || 'Unknown error'}`);
                UI.showMessage(`重播失败: ${result.error || 'Unknown error'}`, 'error');
                this.stopReplay();
            }
        } catch (error) {
            console.error('重播失败:', error);
            // NetworkViewer 已移除
            UI.updateStatus(`重播失败: ${error.message}`);
            UI.showMessage(`重播失败: ${error.message}`, 'error');
            this.stopReplay();
        } finally {
            State.isReplaying = false;
            UI.updateReplayControls(false);
        }
    },

    // 重播所有记录
    async replayAll() {
        if (State.isReplaying) {
            alert('正在重播中，请先停止');
            return;
        }

        if (State.records.length === 0) {
            alert('没有可重播的记录');
            return;
        }

        if (!confirm(`确定要重播全部 ${State.records.length} 条记录吗？`)) {
            return;
        }

        State.isReplaying = true;
        UI.updateReplayControls(true);
        State.currentReplayIndex = 0;

        // 重置所有节点状态（NetworkViewer 已移除，此处保留用于未来扩展）

        // 按顺序重播
        for (let i = 0; i < State.records.length; i++) {
            if (!State.isReplaying) {
                UI.updateStatus('重播已停止');
                break;
            }

            State.currentReplayIndex = i;
            const record = State.records[i];
            const recordId = record.id || i;

            try {
                UI.updateStatus(`重播中 [${i + 1}/${State.records.length}]: ${record.tool_name}...`);
                // NetworkViewer 已移除

                const response = await fetch(`${API_BASE_URL}/api/replay`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        record_id: recordId,
                        record: record
                    })
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`HTTP error! status: ${response.status}, ${errorText}`);
                }

                const result = await response.json();

                if (result.success) {
                    // NetworkViewer 已移除
                    this.updateRecordItemStatus(recordId, true);
                } else {
                    // NetworkViewer 已移除
                    this.updateRecordItemStatus(recordId, false);
                    UI.updateStatus(`重播失败 [${i + 1}/${State.records.length}]: ${result.error || 'Unknown error'}`);
                    UI.showMessage(`重播失败: ${result.error || 'Unknown error'}`, 'error');
                    State.isReplaying = false;
                    UI.updateReplayControls(false);
                    return;
                }

                await new Promise(resolve => setTimeout(resolve, REPLAY_DELAY_MS));
            } catch (error) {
                console.error('重播失败:', error);
                // NetworkViewer 已移除
                this.updateRecordItemStatus(recordId, false);
                UI.updateStatus(`重播失败 [${i + 1}/${State.records.length}]: ${error.message}`);
                UI.showMessage(`重播失败: ${error.message}`, 'error');
                State.isReplaying = false;
                UI.updateReplayControls(false);
                return;
            }
        }

        State.isReplaying = false;
        UI.updateReplayControls(false);
        UI.updateStatus('重播完成');
    },

    // 停止重播
    stopReplay() {
        State.isReplaying = false;
        UI.updateReplayControls(false);
        UI.updateStatus('重播已停止');
        
        // 重置所有执行中的节点状态
        State.records.forEach((record, index) => {
            const recordId = record.id || index;
            const node = State.nodes.find(n => n.id === recordId);
            if (node && node.status === NODE_STATUS.REPLAYING) {
                // NetworkViewer 已移除
            }
        });
    },

    // 更新记录列表中的状态显示
    updateRecordItemStatus(recordId, success) {
        const record = State.records.find(r => (r.id || State.records.indexOf(r)) === recordId);
        if (!record) return;

        record.success = success;
        
        const recordItems = document.querySelectorAll('.record-item');
        recordItems.forEach((item, index) => {
            const itemRecordId = State.records[index]?.id || index;
            if (itemRecordId === recordId) {
                item.className = `record-item ${success ? 'success' : 'error'}`;
                
                const statusBadge = item.querySelector('.record-item-status');
                if (statusBadge) {
                    statusBadge.className = `record-item-status ${success ? 'status-success' : 'status-error'}`;
                    statusBadge.textContent = success ? '✓ 成功' : '✗ 错误';
                }
            }
        });
    }
};

