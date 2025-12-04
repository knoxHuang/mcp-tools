// UI 工具函数
const UI = {
    // 错误信息列表
    errorList: [],

    // 更新状态显示
    updateStatus(message) {
        const statusEl = document.getElementById('status');
        if (statusEl) {
            statusEl.textContent = message;
        }
    },

    // 显示消息
    showMessage(message, type) {
        // 在状态栏显示消息
        this.updateStatus(message);
        
        // 如果是错误消息，添加到错误面板
        if (type === 'error') {
            this.addError(message, null);
        }
        
        // 如果详情面板已打开，也在详情面板中显示
        const detailsContent = document.querySelector('.record-item.expanded .record-details');
        if (detailsContent) {
            const messageDiv = document.createElement('div');
            messageDiv.className = type === 'success' ? 'success-message' : 'error-message';
            messageDiv.textContent = message;
            detailsContent.insertBefore(messageDiv, detailsContent.firstChild);
            
            // 自动移除
            setTimeout(() => {
                messageDiv.remove();
            }, MESSAGE_AUTO_REMOVE_MS);
        }
    },

    // 添加错误信息
    addError(message, errorDetail) {
        const errorItem = {
            id: Date.now() + Math.random(),
            message: message,
            detail: errorDetail,
            time: new Date().toLocaleTimeString()
        };
        
        this.errorList.unshift(errorItem); // 添加到开头
        
        // 限制错误列表长度
        if (this.errorList.length > 10) {
            this.errorList = this.errorList.slice(0, 10);
        }
        
        this.updateErrorPanel();
    },

    // 更新错误面板显示
    updateErrorPanel() {
        const panel = document.getElementById('errorPanel');
        const messageEl = document.getElementById('errorPanelMessage');
        
        if (!panel || !messageEl) return;
        
        if (this.errorList.length === 0) {
            panel.classList.remove('show');
            return;
        }
        
        panel.classList.add('show');
        
        // 只显示最新的错误信息（第一行）
        const latestError = this.errorList[0];
        const errorCount = this.errorList.length;
        let displayText = this.escapeHtml(latestError.message);
        
        // 如果有多个错误，显示数量
        if (errorCount > 1) {
            displayText += ` (共 ${errorCount} 个错误)`;
        }
        
        messageEl.textContent = displayText;
    },
    
    // 显示最新错误的详情
    showLatestErrorDetail() {
        if (this.errorList.length === 0) return;
        const latestError = this.errorList[0];
        this.showErrorDetail(latestError.id);
    },

    // 显示错误详情
    showErrorDetail(errorId) {
        const error = this.errorList.find(e => e.id === errorId || e.id.toString() === errorId.toString());
        if (!error) return;
        
        // 在控制台输出详细错误
        console.group('🔴 任务执行错误详情');
        console.error('错误消息:', error.message);
        if (error.detail) {
            console.error('详细错误:', error.detail);
        }
        if (error.stack) {
            console.error('错误堆栈:', error.stack);
        }
        console.groupEnd();
        
        // 提示用户打开开发者工具
        alert('详细错误信息已输出到控制台，请按 F12 或右键选择"检查"打开开发者工具查看。\n\n错误消息: ' + error.message);
    },

    // 隐藏错误面板
    hideErrorPanel() {
        const panel = document.getElementById('errorPanel');
        if (panel) {
            panel.classList.remove('show');
        }
    },

    // 清空错误列表
    clearErrors() {
        this.errorList = [];
        this.updateErrorPanel();
    },

    // HTML 转义
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    // 更新重播控制按钮状态
    updateReplayControls(replaying) {
        const replayAllBtn = document.getElementById('replayAllBtn');
        const stopBtn = document.getElementById('stopBtn');
        
        if (replayAllBtn) {
            replayAllBtn.disabled = replaying;
        }
        if (stopBtn) {
            stopBtn.disabled = !replaying;
        }
        
        document.querySelectorAll('.replay-btn').forEach(btn => {
            btn.disabled = replaying;
            if (replaying) {
                btn.textContent = '重播中...';
            } else {
                btn.textContent = '重播此记录';
            }
        });
    },
    
    // 显示加载中状态
    showLoading(message = '加载中...') {
        this.updateStatus(message);
    },
    
    // 显示确认对话框
    confirm(message) {
        return window.confirm(message);
    },
    
    // 显示提示对话框
    prompt(message, defaultValue = '') {
        return window.prompt(message, defaultValue);
    },
    
    // 格式化时间戳
    formatTimestamp(timestamp) {
        if (!timestamp) return '未知时间';
        try {
            return new Date(timestamp).toLocaleString('zh-CN');
        } catch (e) {
            return timestamp;
        }
    },
    
    // 格式化执行时间（毫秒转可读格式）
    formatDuration(ms) {
        if (!ms || ms < 0) return '0ms';
        if (ms < 1000) return `${ms}ms`;
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        if (minutes > 0) {
            return `${minutes}分${seconds % 60}秒`;
        }
        return `${seconds}秒`;
    }
};

