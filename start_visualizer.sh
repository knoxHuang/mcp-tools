#!/bin/bash

# 启动可视化服务器
# 需要先安装依赖: pip install fastapi uvicorn

echo "启动 MCP Tools Records 可视化服务器..."
echo "访问地址: http://localhost:8000"

# 激活虚拟环境
source venv/bin/activate

# 启动服务器
python3 visualizer_server.py

