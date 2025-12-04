// 主入口文件
document.addEventListener('DOMContentLoaded', () => {
    // 检查 Graph 库是否已加载
    if (!window.Graph) {
        console.error('Graph 库未加载');
        alert('Graph 库加载失败，请检查文件路径');
        return;
    }
    
    // 创建默认蓝图
    Blueprint.createNewBlueprint('默认蓝图');
    
    // 初始化编辑模式
    Blueprint.renderBlueprintTabs();
    
    setTimeout(() => {
        NetworkEditor.init();
        Tools.loadToolsList();
    }, 100);
    
    // 添加快捷键监听 (Cmd+S / Ctrl+S)
    document.addEventListener('keydown', (e) => {
        // Cmd+S (Mac) 或 Ctrl+S (Windows/Linux)
        if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault();
            Blueprint.saveBlueprint();
        }
    });
    
    // 页面刷新前提示保存
    window.addEventListener('beforeunload', (e) => {
        if (Blueprint.hasUnsavedBlueprints()) {
            const message = '有未保存的蓝图，确定要离开吗？';
            e.preventDefault();
            e.returnValue = message;
            return message;
        }
    });
});

// 全局函数，供HTML调用
window.createNewBlueprint = Blueprint.createNewBlueprint.bind(Blueprint);
window.deleteBlueprint = Blueprint.deleteBlueprint.bind(Blueprint);
window.saveBlueprint = Blueprint.saveBlueprint.bind(Blueprint);
window.executeCurrentBlueprint = Blueprint.executeCurrentBlueprint.bind(Blueprint);
window.loadBlueprintList = Blueprint.loadBlueprintList.bind(Blueprint);
window.loadToolsList = Tools.loadToolsList.bind(Tools);
window.filterTools = Tools.filterTools.bind(Tools);
window.replayRecord = Records.replayRecord.bind(Records);
window.replayAll = Records.replayAll.bind(Records);
window.stopReplay = Records.stopReplay.bind(Records);
// handleContextMenuAction 已在 HTML 中定义，使用全局函数
window.NetworkEditor = NetworkEditor;
window.saveNodeConfig = NetworkEditor.saveNodeConfig.bind(NetworkEditor);
window.closeConfigPanel = NetworkEditor.closeConfigPanel.bind(NetworkEditor);
// saveNodeDetailsFromPanel 已不再需要，参数实时保存
window.deleteNodeFromPanel = NetworkEditor.deleteNodeFromPanel.bind(NetworkEditor);
window.toggleConfigOnCreate = NetworkEditor.toggleConfigOnCreate.bind(NetworkEditor);
window.confirmDragConfig = NetworkEditor.confirmDragConfig.bind(NetworkEditor);
window.closeDragConfigPanel = NetworkEditor.closeDragConfigPanel.bind(NetworkEditor);
window.UI = UI;

