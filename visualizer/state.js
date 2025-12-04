// 全局状态管理
const State = {
    // 查看模式状态
    records: [],
    nodes: [],
    edges: [],
    selectedRecordId: null,
    isReplaying: false,
    replayQueue: [],
    currentReplayIndex: 0,
    nodePositions: {},

    // 编辑模式状态
    editNodes: [],
    editEdges: [],
    toolsList: [],
    filteredToolsList: [],
    currentNodeConfig: null,
    currentBlueprintId: 'blueprint_1',
    blueprints: {},
    blueprintCounter: 1,
    draggedTool: null,
    contextMenuNodeId: null,
    contextMenuEdgeId: null,  // 右键菜单选中的连接线ID
    selectedNodeId: null,  // 当前在详情面板中选中的节点ID
    showConfigOnCreate: false,  // 新建任务前是否显示配置窗口
    pendingNodeData: null,  // 待创建的节点数据（工具、坐标等）
    
    // 重置编辑模式状态
    resetEditState() {
        this.editNodes = [];
        this.editEdges = [];
        this.currentNodeConfig = null;
        this.selectedNodeId = null;
        this.contextMenuNodeId = null;
        this.contextMenuEdgeId = null;
        this.draggedTool = null;
        this.pendingNodeData = null;
    },
    
    // 重置查看模式状态
    resetViewState() {
        this.records = [];
        this.nodes = [];
        this.edges = [];
        this.selectedRecordId = null;
        this.isReplaying = false;
        this.replayQueue = [];
        this.currentReplayIndex = 0;
        this.nodePositions = {};
    }
};

