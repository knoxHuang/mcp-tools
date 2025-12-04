#!/usr/bin/env python3
"""
MCP Tools Records 可视化服务器
提供 API 接口用于加载记录和重播功能
"""

import asyncio
import json
import os
from pathlib import Path
from datetime import datetime
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamablehttp_client

# 常量定义
MCP_SERVER_URL = "http://localhost:9527/mcp"
RECORD_DIR = Path("mcp_records")
ERROR_DIR = Path("mcp_errors")
SCHEMA_DIR = Path("mcp_tools_schemas")
BLUEPRINT_DIR = Path("mcp_blueprint")

app = FastAPI(title="MCP Tools Records Visualizer")

# 配置 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 静态文件服务 - 用于提供 visualizer 文件夹下的 JS 文件
app.mount("/visualizer", StaticFiles(directory="visualizer"), name="visualizer")


class ReplayRequest(BaseModel):
    record_id: Any
    record: Dict[str, Any]


class BlueprintExecuteRequest(BaseModel):
    name: str
    nodes: List[Dict[str, Any]]
    edges: List[Dict[str, Any]]


def serialize_result(result: Any) -> Any:
    """序列化结果对象，处理复杂类型"""
    if result is None:
        return None
    
    if isinstance(result, dict):
        return {k: serialize_result(v) for k, v in result.items()}
    
    if isinstance(result, list):
        return [serialize_result(item) for item in result]
    
    if isinstance(result, (str, int, float, bool)):
        return result
    
    if hasattr(result, 'model_dump'):
        return serialize_result(result.model_dump())
    elif hasattr(result, 'dict'):
        return serialize_result(result.dict())
    
    return str(result)


def check_result_code_500(result: Any):
    """
    检查返回结果中的 code 是否为 500
    返回: (is_500, error_message)
    """
    if result is None:
        return False, ""
    
    code = None
    reason = None
    
    # 方式1: 检查 result.structuredContent.result.code
    if hasattr(result, 'structuredContent'):
        structured_content = result.structuredContent
    elif isinstance(result, dict):
        structured_content = result.get("structuredContent")
    else:
        structured_content = None
    
    if structured_content:
        if hasattr(structured_content, 'result'):
            inner_result = structured_content.result
        elif isinstance(structured_content, dict):
            inner_result = structured_content.get("result")
        else:
            inner_result = None
        
        if inner_result:
            if hasattr(inner_result, 'code'):
                code = inner_result.code
                reason = getattr(inner_result, 'reason', None)
            elif isinstance(inner_result, dict):
                code = inner_result.get("code")
                reason = inner_result.get("reason")
    
    # 方式2: 如果方式1没找到，尝试序列化后检查
    if code is None:
        serialized = serialize_result(result)
        if isinstance(serialized, dict):
            structured_content = serialized.get("structuredContent")
            if isinstance(structured_content, dict):
                inner_result = structured_content.get("result")
                if isinstance(inner_result, dict):
                    code = inner_result.get("code")
                    reason = inner_result.get("reason")
    
    if code == 500:
        error_msg = f"返回码 500: {reason}" if reason else "返回码 500: Unknown error"
        return True, error_msg
    
    return False, ""


def check_record_success(record: Dict[str, Any]) -> bool:
    """检查记录是否成功，从 result 中检查 code"""
    # 如果已经有 success 字段且为 True，直接返回
    if record.get('success') is True:
        return True
    
    # 如果有 error 字段，说明是错误
    if record.get('error') is not None:
        return False
    
    # 从 result 中检查 code
    result = record.get('result')
    if result:
        if isinstance(result, dict):
            structured_content = result.get("structuredContent")
            if isinstance(structured_content, dict):
                inner_result = structured_content.get("result")
                if isinstance(inner_result, dict):
                    code = inner_result.get("code")
                    if code == 200:
                        return True
                    else:
                        return False
    
    # 默认返回 False（如果没有明确的成功标志）
    return False


def load_all_records() -> List[Dict[str, Any]]:
    """加载所有历史记录（包括成功和错误记录）"""
    all_records = []
    
    # 加载成功记录
    if RECORD_DIR.exists():
        for file_path in sorted(RECORD_DIR.glob("record_*.json"), reverse=False):
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    record = json.load(f)
                    record['id'] = len(all_records)
                    record['file_path'] = str(file_path)
                    # 检查并设置 success 字段
                    record['success'] = check_record_success(record)
                    all_records.append(record)
            except Exception as e:
                print(f"Warning: Failed to load {file_path}: {e}")
    
    # 加载错误记录
    if ERROR_DIR.exists():
        for file_path in sorted(ERROR_DIR.glob("*.json"), reverse=False):
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    record = json.load(f)
                    record['id'] = len(all_records)
                    record['file_path'] = str(file_path)
                    # 错误记录肯定是失败的
                    record['success'] = False
                    all_records.append(record)
            except Exception as e:
                print(f"Warning: Failed to load {file_path}: {e}")
    
    # 按时间排序
    all_records.sort(key=lambda x: x.get('timestamp', ''))
    
    return all_records


@app.get("/")
async def index():
    """返回 HTML 页面"""
    return FileResponse("visualizer.html")


@app.get("/api/records")
async def get_records():
    """获取所有记录"""
    try:
        records = load_all_records()
        return records
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/tools")
async def get_tools():
    """获取 MCP 服务器上的所有工具列表"""
    try:
        print(f"[API] 开始获取工具列表，MCP 服务器 URL: {MCP_SERVER_URL}")
        
        async with streamablehttp_client(MCP_SERVER_URL) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                print(f"[API] 初始化 MCP 会话...")
                await session.initialize()
                print(f"[API] MCP 会话初始化完成，获取工具列表...")
                
                tools = await session.list_tools()
                print(f"[API] 获取到 {len(tools.tools) if tools.tools else 0} 个工具")
                
                tools_list = []
                for tool in tools.tools:
                    tool_dict = {
                        "name": tool.name,
                        "description": getattr(tool, "description", ""),
                        "inputSchema": None
                    }
                    
                    # 获取 inputSchema
                    input_schema = getattr(tool, "inputSchema", None)
                    if input_schema is None:
                        # 兼容旧版本
                        input_schema = getattr(tool, "parameters", None)
                    if input_schema:
                        tool_dict["inputSchema"] = serialize_result(input_schema)
                    
                    tools_list.append(tool_dict)
                
                print(f"[API] 工具列表处理完成，返回 {len(tools_list)} 个工具")
                return tools_list
    except ConnectionError as e:
        error_msg = f"无法连接到 MCP 服务器 ({MCP_SERVER_URL})，请确保服务器正在运行。错误: {str(e)}"
        print(f"[API] {error_msg}")
        raise HTTPException(status_code=500, detail=error_msg)
    except TimeoutError as e:
        error_msg = f"连接 MCP 服务器超时 ({MCP_SERVER_URL})，请检查服务器是否正常运行。错误: {str(e)}"
        print(f"[API] {error_msg}")
        raise HTTPException(status_code=500, detail=error_msg)
    except Exception as e:
        error_msg = f"获取工具列表失败: {str(e)}。请确保 MCP 服务器正在运行 ({MCP_SERVER_URL})"
        print(f"[API] {error_msg}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=error_msg)


@app.post("/api/replay")
async def replay_record(request: ReplayRequest):
    """重播单个记录"""
    try:
        print(f"[API] 收到重播请求: record_id={request.record_id}")
        record = request.record
        tool_name = record.get("tool_name")
        arguments = record.get("arguments", {})
        print(f"[API] 工具名称: {tool_name}, 参数: {arguments}")
        
        async with streamablehttp_client(MCP_SERVER_URL) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                print(f"[API] 初始化 MCP 会话...")
                await session.initialize()
                print(f"[API] MCP 会话初始化完成")
                
                try:
                    print(f"[API] 调用工具: {tool_name}")
                    result = await session.call_tool(name=tool_name, arguments=arguments)
                    print(f"[API] 工具调用完成")
                    
                    # 先序列化结果以便检查
                    serialized_result = serialize_result(result)
                    print(f"[API] 结果序列化完成")
                    
                    # 检查返回结果中的 code
                    code = None
                    reason = None
                    
                    # 方式1: 检查原始 result 对象
                    is_code_500, code_500_error = check_result_code_500(result)
                    
                    # 方式2: 从序列化后的结果中检查 code
                    if isinstance(serialized_result, dict):
                        structured_content = serialized_result.get("structuredContent")
                        if isinstance(structured_content, dict):
                            inner_result = structured_content.get("result")
                            if isinstance(inner_result, dict):
                                code = inner_result.get("code")
                                reason = inner_result.get("reason", "Unknown error")
                    
                    # 如果方式1没找到 code，使用方式2的结果
                    if not is_code_500 and code is not None:
                        if code == 500:
                            is_code_500 = True
                            code_500_error = f"返回码 500: {reason}"
                    
                    # 判断成功状态：只有 code 为 200 才算成功
                    if code is None:
                        # 没有 code 字段，返回错误
                        print(f"[API] 重播失败: 返回结果中没有 code 字段")
                        return {
                            "success": False,
                            "error": "返回结果中没有 code 字段",
                            "result": serialized_result
                        }
                    
                    if code == 200:
                        print(f"[API] 重播成功: code=200")
                        return {
                            "success": True,
                            "result": serialized_result
                        }
                    else:
                        # code 存在但不是 200，返回错误
                        error_msg = f"返回码 {code}: {reason or 'Unknown error'}"
                        print(f"[API] 重播失败: {error_msg}")
                        return {
                            "success": False,
                            "error": error_msg,
                            "result": serialized_result
                        }
                except Exception as e:
                    error_msg = str(e)
                    print(f"[API] 工具调用异常: {error_msg}")
                    import traceback
                    traceback.print_exc()
                    return {
                        "success": False,
                        "error": error_msg
                    }
    except Exception as e:
        print(f"[API] 重播请求处理异常: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class BlueprintSaveRequest(BaseModel):
    name: str
    nodes: List[Dict[str, Any]]
    edges: List[Dict[str, Any]]


@app.post("/api/blueprint/save")
async def save_blueprint(request: BlueprintSaveRequest):
    """保存蓝图到 mcp_blueprint 文件夹"""
    try:
        # 确保目录存在
        BLUEPRINT_DIR.mkdir(exist_ok=True)
        
        # 使用蓝图名称作为文件名（清理非法字符）
        # 移除或替换文件名中的非法字符
        safe_name = request.name.replace('/', '_').replace('\\', '_').replace(':', '_').replace('*', '_').replace('?', '_').replace('"', '_').replace('<', '_').replace('>', '_').replace('|', '_')
        filename = f"{safe_name}.json"
        filepath = BLUEPRINT_DIR / filename
        
        # 构建蓝图数据
        blueprint = {
            "name": request.name,
            "created_at": datetime.now().isoformat(),
            "nodes": request.nodes,
            "edges": request.edges
        }
        
        # 保存文件（如果同名文件存在，直接覆盖）
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(blueprint, f, indent=2, ensure_ascii=False)
        
        return {
            "success": True,
            "filename": filename,
            "filepath": str(filepath)
        }
    except Exception as e:
        print(f"[API] 保存蓝图失败: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/blueprint/list")
async def list_blueprints():
    """获取所有保存的蓝图列表"""
    try:
        # 确保目录存在
        BLUEPRINT_DIR.mkdir(exist_ok=True)
        
        blueprints = []
        # 匹配所有 .json 文件（不再限制 blueprint_ 前缀）
        for file_path in sorted(BLUEPRINT_DIR.glob("*.json"), reverse=True):
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    blueprint = json.load(f)
                    # 添加文件信息
                    blueprint['filename'] = file_path.name
                    blueprint['filepath'] = str(file_path)
                    blueprints.append(blueprint)
            except Exception as e:
                print(f"Warning: Failed to load {file_path}: {e}")
        
        return blueprints
    except Exception as e:
        print(f"[API] 获取蓝图列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/blueprint/load/{filename}")
async def load_blueprint(filename: str):
    """加载指定的蓝图"""
    try:
        filepath = BLUEPRINT_DIR / filename
        if not filepath.exists():
            raise HTTPException(status_code=404, detail="Blueprint not found")
        
        with open(filepath, 'r', encoding='utf-8') as f:
            blueprint = json.load(f)
        
        return blueprint
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API] 加载蓝图失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/blueprint/delete/{filename}")
async def delete_blueprint(filename: str):
    """删除指定的蓝图文件"""
    try:
        filepath = BLUEPRINT_DIR / filename
        if not filepath.exists():
            raise HTTPException(status_code=404, detail="Blueprint not found")
        
        filepath.unlink()
        print(f"[API] 蓝图已删除: {filename}")
        
        return {"success": True, "message": f"蓝图 {filename} 已删除"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API] 删除蓝图失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/blueprint/execute")
async def execute_blueprint(request: BlueprintExecuteRequest):
    """执行蓝图（按顺序调用工具）"""
    try:
        print(f"[API] 收到执行蓝图请求: {request.name}, 节点数: {len(request.nodes)}")
        
        if not request.nodes:
            return {
                "success": False,
                "error": "蓝图为空，没有可执行的节点"
            }
        
        executed_count = 0
        errors = []
        
        async with streamablehttp_client(MCP_SERVER_URL) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                
                # 按顺序执行每个节点
                for i, node in enumerate(request.nodes):
                    tool_name = node.get("tool_name")
                    arguments = node.get("arguments", {})
                    
                    if not tool_name:
                        errors.append(f"节点 {i+1}: 缺少工具名称")
                        continue
                    
                    try:
                        print(f"[API] 执行节点 {i+1}/{len(request.nodes)}: {tool_name}")
                        result = await session.call_tool(name=tool_name, arguments=arguments)
                        
                        # 检查结果
                        serialized_result = serialize_result(result)
                        is_code_500, code_500_error = check_result_code_500(result)
                        
                        if is_code_500:
                            error_msg = code_500_error or "工具返回 code 500"
                            errors.append(f"节点 {i+1} ({tool_name}): {error_msg}")
                            print(f"[API] 节点 {i+1} 执行失败: {error_msg}")
                            # 遇到错误，停止执行
                            break
                        else:
                            executed_count += 1
                            print(f"[API] 节点 {i+1} 执行成功")
                        
                        # 等待一小段时间再执行下一个
                        await asyncio.sleep(0.5)
                        
                    except Exception as e:
                        error_msg = str(e)
                        errors.append(f"节点 {i+1} ({tool_name}): {error_msg}")
                        print(f"[API] 节点 {i+1} 执行异常: {error_msg}")
                        # 遇到错误，停止执行
                        break
        
        if errors:
            return {
                "success": False,
                "error": "; ".join(errors),
                "executed_count": executed_count
            }
        else:
            return {
                "success": True,
                "message": f"成功执行 {executed_count} 个工具",
                "executed_count": executed_count
            }
            
    except Exception as e:
        print(f"[API] 执行蓝图失败: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

