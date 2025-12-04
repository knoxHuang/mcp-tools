#!/usr/bin/env python3
import asyncio
import ast
import json
import os
import re
from datetime import datetime
from pathlib import Path
from pprint import pprint
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamablehttp_client

MCP_SERVER_URL = "http://localhost:9527/mcp"
RECORD_DIR = Path("mcp_records")  # 成功记录存储目录
ERROR_DIR = Path("mcp_errors")  # 错误记录存储目录
SCHEMA_DIR = Path("mcp_tools_schemas")  # Schema 定义存储目录


def get_tool_parameters(tool):
    """
    获取 tool 参数 schema
    兼容最新 SDK 结构
    """
    # MCP SDK 使用 inputSchema 属性
    schema = getattr(tool, "inputSchema", None)
    if schema is not None:
        return schema

    # 兼容旧版本：尝试 parameters 属性
    schema = getattr(tool, "parameters", None)
    if schema is not None:
        return schema

    # 尝试 declaration.parameters
    declaration = getattr(tool, "declaration", None)
    if declaration:
        return getattr(declaration, "parameters", None)

    # 尝试 schema 或 schema() 可调用
    schema2 = getattr(tool, "schema", None)
    if schema2:
        if callable(schema2):
            schema2 = schema2()  # 调用函数获取 dict
        if isinstance(schema2, dict):
            return schema2.get("parameters") or schema2.get("inputSchema")
    return None


def get_tool_schemas(tool):
    """
    获取工具的完整 schema 定义（包括输入和输出）
    返回: {
        "name": 工具名称,
        "description": 工具描述,
        "inputSchema": 输入参数 schema,
        "outputSchema": 输出结果 schema,
        "annotations": 注解信息
    }
    """
    schemas = {
        "name": getattr(tool, "name", "unknown"),
        "description": getattr(tool, "description", None),
        "inputSchema": None,
        "outputSchema": None,
        "annotations": None
    }
    
    # 获取 inputSchema
    input_schema = getattr(tool, "inputSchema", None)
    if input_schema is None:
        # 兼容旧版本
        input_schema = getattr(tool, "parameters", None)
    schemas["inputSchema"] = input_schema
    
    # 获取 outputSchema
    schemas["outputSchema"] = getattr(tool, "outputSchema", None)
    
    # 获取 annotations
    schemas["annotations"] = serialize_result(getattr(tool, "annotations", None))
    
    return schemas


def save_tools_schemas(tools: list, filename: str = None):
    """保存所有工具的 schema 定义，每个工具单独存到一个 .json 文件"""
    SCHEMA_DIR.mkdir(exist_ok=True)
    
    saved_files = []
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    
    for tool in tools:
        tool_schema = get_tool_schemas(tool)
        tool_name = tool_schema.get("name", "unknown")
        
        # 生成安全的文件名
        safe_name = tool_name.replace("/", "_").replace("\\", "_").replace(":", "_")
        schema_filename = SCHEMA_DIR / f"{safe_name}_{timestamp}.json"
        
        # 保存单个工具的 schema
        schema_data = {
            "timestamp": datetime.now().isoformat(),
            "tool": tool_schema
        }
        
        with open(schema_filename, 'w', encoding='utf-8') as f:
            json.dump(schema_data, f, indent=2, ensure_ascii=False, default=str)
        
        saved_files.append(schema_filename)
    
    return saved_files


def save_single_tool_schema(tool, filename: str = None):
    """保存单个工具的 schema 定义到文件"""
    SCHEMA_DIR.mkdir(exist_ok=True)
    
    tool_schema = get_tool_schemas(tool)
    
    if filename is None:
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_name = tool_schema["name"].replace("/", "_").replace("\\", "_").replace(":", "_")
        filename = SCHEMA_DIR / f"{safe_name}_{timestamp}.json"
    else:
        filename = SCHEMA_DIR / filename
    
    schema_data = {
        "timestamp": datetime.now().isoformat(),
        "tool": tool_schema
    }
    
    # 保存到文件
    with open(filename, 'w', encoding='utf-8') as f:
        json.dump(schema_data, f, indent=2, ensure_ascii=False, default=str)
    
    return filename


def generate_args_template(schema: dict) -> dict:
    """根据 schema 自动生成调用模板"""
    if not schema or "type" not in schema:
        return {}

    typ = schema["type"]
    if typ == "string":
        return ""
    elif typ in ("number", "integer"):
        return 0
    elif typ == "boolean":
        return False
    elif typ == "array":
        items = schema.get("items")
        return [] if not items else [generate_args_template(items)]
    elif typ == "object":
        props = schema.get("properties", {})
        required = schema.get("required", [])
        obj = {}
        for k, v in props.items():
            if k in required:
                obj[k] = generate_args_template(v)
        return obj
    else:
        return None


def print_schema(schema: dict, indent: int = 0):
    """打印参数 schema"""
    if not schema:
        return
    prefix = "  " * indent
    typ = schema.get("type", "unknown")
    required = schema.get("required", [])
    props = schema.get("properties", {})

    if typ == "object" and props:
        for k, v in props.items():
            req_mark = "(required)" if k in required else "(optional)"
            print(f"{prefix}- {k} {req_mark}, type: {v.get('type', 'unknown')}")
            print_schema(v, indent + 1)
    elif typ == "array":
        items = schema.get("items")
        print(f"{prefix}- [array] items type: {items.get('type', 'unknown') if items else 'unknown'}")
        if items:
            print_schema(items, indent + 1)


def parse_value(value_str: str, param_type: str):
    """根据参数类型解析用户输入的值"""
    value_str = value_str.strip()
    if not value_str:
        return None
    
    if param_type == "string":
        return value_str
    elif param_type == "integer":
        try:
            return int(value_str)
        except ValueError:
            raise ValueError(f"无效的整数: {value_str}")
    elif param_type == "number":
        try:
            return float(value_str)
        except ValueError:
            raise ValueError(f"无效的数字: {value_str}")
    elif param_type == "boolean":
        lower = value_str.lower()
        if lower in ("true", "1", "yes", "y"):
            return True
        elif lower in ("false", "0", "no", "n"):
            return False
        else:
            raise ValueError(f"无效的布尔值，请输入 true/false 或 1/0")
    elif param_type == "array":
        try:
            return json.loads(value_str)
        except json.JSONDecodeError:
            raise ValueError(f"无效的 JSON 数组格式")
    else:
        return value_str


def interactive_input_value(param_name: str, param_schema: dict, is_required: bool = False) -> any:
    """交互式输入单个参数值"""
    param_type = param_schema.get("type", "string")
    description = param_schema.get("description", "")
    default_value = param_schema.get("default")
    
    # 构建提示信息
    prompt_parts = [f"  {param_name}"]
    if is_required:
        prompt_parts.append("(必填)")
    else:
        prompt_parts.append("(可选)")
    
    prompt_parts.append(f"[类型: {param_type}]")
    
    if description:
        prompt_parts.append(f"- {description}")
    
    if default_value is not None:
        prompt_parts.append(f"[默认: {default_value}]")
    
    prompt = " ".join(prompt_parts) + ": "
    
    # 如果是可选参数，先询问是否填写
    if not is_required:
        include = input(f"  是否填写 {param_name}? (y/N): ").strip().lower()
        if include not in ("y", "yes"):
            return None
    
    # 循环输入直到有效
    while True:
        try:
            user_input = input(prompt).strip()
            
            # 如果为空且有默认值，使用默认值
            if not user_input and default_value is not None:
                return default_value
            
            # 如果为空且是必填，要求重新输入
            if not user_input and is_required:
                print("    此参数为必填项，请输入值")
                continue
            
            # 如果为空且非必填，返回 None
            if not user_input:
                return None
            
            # 解析值
            return parse_value(user_input, param_type)
        except ValueError as e:
            print(f"    错误: {e}，请重新输入")
        except KeyboardInterrupt:
            print("\n    已取消")
            return None


def interactive_input_args(schema: dict, prefix: str = "") -> dict:
    """交互式逐个输入参数"""
    if not schema or schema.get("type") != "object":
        return {}
    
    properties = schema.get("properties", {})
    required = schema.get("required", [])
    result = {}
    
    print(f"\n{prefix}开始输入参数:")
    
    for param_name, param_schema in properties.items():
        is_required = param_name in required
        param_type = param_schema.get("type", "string")
        
        # 处理嵌套对象
        if param_type == "object":
            print(f"\n{prefix}参数 '{param_name}' 是一个对象，请输入其属性:")
            nested_result = interactive_input_args(param_schema, prefix + "  ")
            if nested_result or is_required:
                result[param_name] = nested_result
        # 处理数组
        elif param_type == "array":
            items_schema = param_schema.get("items", {})
            print(f"\n{prefix}参数 '{param_name}' 是一个数组")
            if is_required:
                while True:
                    array_input = input(f"  {param_name} (必填) [JSON 数组格式，例如: [\"item1\", \"item2\"]]: ").strip()
                    if not array_input:
                        print("    此参数为必填项，请输入值")
                        continue
                    try:
                        parsed = json.loads(array_input)
                        if not isinstance(parsed, list):
                            print("    请输入有效的数组格式")
                            continue
                        result[param_name] = parsed
                        break
                    except json.JSONDecodeError:
                        print("    无效的 JSON 数组格式，请重新输入")
            else:
                include = input(f"  是否填写 {param_name}? (y/N): ").strip().lower()
                if include in ("y", "yes"):
                    while True:
                        array_input = input(f"  {param_name} [JSON 数组格式]: ").strip()
                        if not array_input:
                            break
                        try:
                            parsed = json.loads(array_input)
                            if not isinstance(parsed, list):
                                print("    请输入有效的数组格式")
                                continue
                            result[param_name] = parsed
                            break
                        except json.JSONDecodeError:
                            print("    无效的 JSON 数组格式，请重新输入")
        # 处理基本类型
        else:
            value = interactive_input_value(param_name, param_schema, is_required)
            if value is not None:
                result[param_name] = value
    
    return result


def serialize_result(result: any) -> any:
    """序列化结果对象，处理复杂类型"""
    if result is None:
        return None
    
    # 如果是字典，递归处理
    if isinstance(result, dict):
        return {k: serialize_result(v) for k, v in result.items()}
    
    # 如果是列表，递归处理
    if isinstance(result, list):
        return [serialize_result(item) for item in result]
    
    # 如果是基本类型，直接返回
    if isinstance(result, (str, int, float, bool)):
        return result
    
    # 尝试转换为字典（处理 Pydantic 模型等）
    if hasattr(result, 'model_dump'):
        return serialize_result(result.model_dump())
    elif hasattr(result, 'dict'):
        return serialize_result(result.dict())
    
    # 最后尝试转换为字符串
    return str(result)


def check_result_code_500(result: any):
    """
    检查返回结果中的 code 是否为 500
    支持多种结果结构
    返回: (is_500, error_message)
    """
    if result is None:
        return False, ""
    
    # 先尝试直接访问（处理 Pydantic 模型等）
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
    
    # 检查 code 是否为 500
    if code == 500:
        error_msg = f"返回码 500: {reason}" if reason else "返回码 500: Unknown error"
        return True, error_msg
    
    return False, ""


def parse_validation_error(error_msg: str) -> dict:
    """解析和美化验证错误信息"""
    if not error_msg:
        return {}
    
    parsed = {
        "summary": "",
        "failed_path": "",
        "failed_value": "",
        "schema_location": "",
        "schema_path": "",
        "schema_definition": None,
        "instance_info": {},
        "full_error": error_msg
    }
    
    # 提取错误摘要
    if "Invalid structured content returned by tool" in error_msg:
        parts = error_msg.split(":", 1)
        if len(parts) > 1:
            parsed["summary"] = parts[0].strip()
            remaining = parts[1].strip()
            
            # 提取失败的值
            if "None is not valid" in remaining:
                parsed["failed_value"] = "None"
            elif "is not valid" in remaining:
                # 尝试提取值
                match = re.search(r"^(.+?)\s+is not valid", remaining)
                if match:
                    parsed["failed_value"] = match.group(1).strip()
            
            # 提取失败路径和 schema 信息
            if "Failed validating" in remaining:
                # 提取 schema 位置（如 'anyOf'）
                path_match = re.search(r"Failed validating\s+['\"](.+?)['\"]\s+in\s+schema", remaining)
                if path_match:
                    parsed["schema_location"] = path_match.group(1)
                
                # 提取完整的 schema 路径
                schema_path_match = re.search(r"in\s+schema\[(.+?)\]:", remaining)
                if schema_path_match:
                    parsed["schema_path"] = schema_path_match.group(1)
                
                # 尝试提取 schema 定义（在冒号后面的部分）
                # 匹配从 schema[...]: 到 \n\nOn instance 之间的内容
                schema_def_match = re.search(r"schema\[.+?\]:\s*(\{.*?)\n\nOn instance", remaining, re.DOTALL)
                if schema_def_match:
                    schema_str = schema_def_match.group(1).strip()
                    schema_obj = {
                        "raw": schema_str,
                        "parsed_json": None,
                        "parse_error": None
                    }
                    
                    try:
                        # 尝试将 schema 字符串解析为 Python 字典
                        # 使用 ast.literal_eval 安全地解析
                        parsed_dict = ast.literal_eval(schema_str)
                        
                        # 将 Python 对象转换为 JSON 格式
                        # 使用 json.dumps 确保格式正确
                        schema_obj["parsed_json"] = parsed_dict
                        
                    except Exception as e:
                        # 如果解析失败，记录错误
                        schema_obj["parse_error"] = str(e)
                        
                        # 尝试使用 eval（不安全，但作为备选方案）
                        try:
                            parsed_dict = eval(schema_str)
                            schema_obj["parsed_json"] = parsed_dict
                            schema_obj["parse_error"] = None
                        except Exception as e2:
                            schema_obj["parse_error"] = f"ast.literal_eval failed: {e}, eval failed: {e2}"
                    
                    parsed["schema_definition"] = schema_obj
                
                # 提取实例路径和值
                if "On instance" in remaining:
                    instance_match = re.search(r"On instance\[(.+?)\]:\s*(.+)", remaining, re.DOTALL)
                    if instance_match:
                        parsed["failed_path"] = instance_match.group(1)
                        instance_value = instance_match.group(2).strip()
                        parsed["instance_info"] = {
                            "path": instance_match.group(1),
                            "value": instance_value,
                            "value_type": type(instance_value).__name__ if instance_value != "None" else "NoneType"
                        }
    
    return parsed


def save_tool_call_record(tool_name: str, arguments: dict, result: any, error: str = None, raw_data: any = None, validation_error: bool = False):
    """保存工具调用记录到本地文件"""
    try:
        # 根据是否有错误决定保存目录
        has_error = error is not None
        target_dir = ERROR_DIR if has_error else RECORD_DIR
        
        # 确保记录目录存在
        target_dir.mkdir(exist_ok=True)
        
        # 生成记录文件名（使用时间戳）
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        if has_error:
            if validation_error:
                prefix = "validation_error"
            elif error and ("返回码 500" in error or "code 500" in error.lower()):
                prefix = "code_500_error"
            else:
                prefix = "error"
        else:
            prefix = "record"
        filename = target_dir / f"{prefix}_{timestamp}.json"
        
        # 序列化结果
        serialized_result = serialize_result(result)
        serialized_raw_data = serialize_result(raw_data) if raw_data is not None else None
        
        # 构建记录数据
        record = {
            "timestamp": datetime.now().isoformat(),
            "tool_name": tool_name,
            "arguments": arguments,
            "result": serialized_result,
            "success": error is None,
            "validation_error": validation_error
        }
        
        # 处理错误信息
        if error:
            if validation_error:
                # 美化验证错误信息
                parsed_error = parse_validation_error(error)
                record["error"] = {
                    "type": "schema_validation_failed",
                    "summary": parsed_error.get("summary", "Schema validation failed"),
                    "failed_path": parsed_error.get("failed_path", ""),
                    "failed_value": parsed_error.get("failed_value", ""),
                    "schema_location": parsed_error.get("schema_location", ""),
                    "schema_path": parsed_error.get("schema_path", ""),
                    "schema_definition": parsed_error.get("schema_definition"),
                    "instance_info": parsed_error.get("instance_info", {}),
                    "full_error_message": parsed_error.get("full_error", error)
                }
            elif "返回码 500" in error or "code 500" in error.lower():
                # Code 500 错误
                record["error"] = {
                    "type": "code_500_error",
                    "message": error,
                    "code": 500
                }
            else:
                # 普通错误
                record["error"] = {
                    "type": "general_error",
                    "message": error
                }
        else:
            record["error"] = None
        
        # 如果是验证错误且有原始数据，添加原始数据
        if validation_error and serialized_raw_data is not None:
            # 提取 structuredContent 作为主要数据
            if isinstance(serialized_raw_data, dict):
                structured_content = serialized_raw_data.get("structuredContent")
                if structured_content:
                    record["raw_result_data"] = structured_content
                else:
                    record["raw_result_data"] = serialized_raw_data
            else:
                record["raw_result_data"] = serialized_raw_data
        
        # 保存到文件
        with open(filename, 'w', encoding='utf-8') as f:
            json.dump(record, f, indent=2, ensure_ascii=False, default=str)
        
        return filename
    except Exception as e:
        # 如果保存失败，打印错误信息并重新抛出异常
        print(f"❌ 保存记录时发生错误: {e}")
        import traceback
        traceback.print_exc()
        raise


def load_all_records():
    """加载所有历史记录，按时间从旧到新排序"""
    if not RECORD_DIR.exists():
        return []
    
    records = []
    # 按时间从旧到新排序（reverse=False 表示升序，旧的在前面）
    for file_path in sorted(RECORD_DIR.glob("record_*.json"), reverse=False):
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                record = json.load(f)
                record['file_path'] = str(file_path)
                records.append(record)
        except Exception as e:
            print(f"Warning: Failed to load {file_path}: {e}")
    
    return records


def list_records():
    """列出所有历史记录"""
    records = load_all_records()
    if not records:
        print("没有找到历史记录")
        return None
    
    print("\n历史记录列表:")
    print("="*80)
    for idx, record in enumerate(records, 1):
        status = "✓" if record.get("success") else "✗"
        timestamp = record.get("timestamp", "Unknown")
        tool_name = record.get("tool_name", "Unknown")
        print(f"{idx}. [{status}] {timestamp} - {tool_name}")
        if record.get("error"):
            print(f"   错误: {record['error']}")
    
    return records


async def replay_record(session: ClientSession, record: dict, save_record: bool = False):
    """
    重播单个工具调用记录
    :param session: MCP 会话
    :param record: 要重播的记录
    :param save_record: 是否保存重播结果（默认 False，重播时不保存）
    """
    tool_name = record.get("tool_name")
    arguments = record.get("arguments", {})
    
    print(f"\n重播工具调用: {tool_name}")
    print(f"参数: {json.dumps(arguments, indent=2, ensure_ascii=False)}")
    
    try:
        result = await session.call_tool(name=tool_name, arguments=arguments)
        print("\n工具调用结果:")
        pprint(result)
        
        # 检查返回结果中的 code 是否为 500
        is_code_500, code_500_error = check_result_code_500(result)
        
        if is_code_500:
            print(f"\n⚠️  检测到返回码 500: {code_500_error}")
            # 只要报错了，就应该存错误记录，不需要判断 save_record
            record_file = save_tool_call_record(
                tool_name, 
                arguments, 
                result, 
                code_500_error
            )
            print(f"✗ 错误记录已保存到: {record_file}")
            return False
        
        # 如果允许保存且没有错误，保存成功记录
        if save_record:
            save_tool_call_record(tool_name, arguments, result, None)
            print("✓ 重播结果已保存")
        
        return True
    except Exception as e:
        error_msg = str(e)
        print(f"\n重播失败: {error_msg}")
        
        # 检查是否是 schema 验证错误
        is_validation_error = "Invalid structured content" in error_msg or "not valid under any of the given schemas" in error_msg
        
        if is_validation_error:
            # 尝试通过底层调用获取返回值（绕过验证）
            raw_result = None
            try:
                from mcp import types
                # 使用 send_request 直接调用，绕过 call_tool 的验证
                raw_result = await session.send_request(
                    types.ClientRequest(
                        types.CallToolRequest(
                            params=types.CallToolRequestParams(
                                name=tool_name, 
                                arguments=arguments
                            ),
                        )
                    ),
                    types.CallToolResult,
                )
            except Exception as inner_e:
                # 如果底层调用也失败，记录内部错误
                error_msg = f"{error_msg}\n[内部错误: 无法获取原始返回数据: {inner_e}]"
            
            # 只要报错了，就应该存错误记录，不需要判断 save_record
            record_file = save_tool_call_record(
                tool_name, 
                arguments, 
                None, 
                error_msg, 
                raw_data=raw_result,
                validation_error=True
            )
            print(f"⚠️  Schema 验证失败，详细数据已保存到: {record_file}")
        else:
            # 只要报错了，就应该存错误记录，不需要判断 save_record
            record_file = save_tool_call_record(tool_name, arguments, None, error_msg)
            print(f"✗ 错误记录已保存到: {record_file}")
        
        return False


async def replay_menu(session: ClientSession):
    """重播菜单"""
    records = load_all_records()
    if not records:
        print("没有找到历史记录")
        return
    
    while True:
        print("\n" + "="*80)
        print("重播菜单")
        print("="*80)
        for idx, record in enumerate(records, 1):
            status = "✓" if record.get("success") else "✗"
            timestamp = record.get("timestamp", "Unknown")
            tool_name = record.get("tool_name", "Unknown")
            print(f"{idx}. [{status}] {timestamp} - {tool_name}")
        
        print(f"\n{len(records) + 1}. 重播所有记录")
        print(f"{len(records) + 2}. 返回主菜单")
        
        choice = input("\n选择要重播的记录编号: ").strip()
        
        if choice == str(len(records) + 2):
            break
        
        if choice == str(len(records) + 1):
            # 重播所有记录（不保存新记录）
            print("\n开始重播所有记录（不保存新记录）...")
            for idx, record in enumerate(records, 1):
                print(f"\n[{idx}/{len(records)}] ", end="")
                await replay_record(session, record, save_record=False)
                if idx < len(records):
                    continue_choice = input("\n继续下一个? (Y/n): ").strip().lower()
                    if continue_choice in ('n', 'no'):
                        break
        else:
            try:
                record_idx = int(choice) - 1
                if 0 <= record_idx < len(records):
                    # 单个记录重播时也不保存新记录
                    await replay_record(session, records[record_idx], save_record=False)
                else:
                    print("无效的选择")
            except ValueError:
                print("无效的选择")


async def main():
    async with streamablehttp_client(MCP_SERVER_URL) as (read_stream, write_stream, _):
        async with ClientSession(read_stream, write_stream) as session:
            print("Initializing session...")
            await session.initialize()

            tools = await session.list_tools()
            if not tools.tools:
                print("No tools found on the server.")
                return

            # 主循环：持续调用工具
            while True:
                print("\n" + "="*60)
                print("主菜单")
                print("="*60)
                print("1. 调用工具")
                print("2. 查看历史记录")
                print("3. 重播历史记录")
                print("4. 导出所有工具 Schema 定义")
                print("5. 导出单个工具 Schema 定义")
                print("6. 退出")
                
                main_choice = input("\n请选择 (1-6): ").strip()
                
                if main_choice == "6" or main_choice.lower() in ('q', 'quit', 'exit'):
                    print("退出程序")
                    break
                elif main_choice == "2":
                    # 查看历史记录
                    list_records()
                    input("\n按 Enter 键继续...")
                    continue
                elif main_choice == "3":
                    # 重播菜单
                    await replay_menu(session)
                    continue
                elif main_choice == "4":
                    # 导出所有工具 Schema 定义
                    print("\n正在导出所有工具的 Schema 定义...")
                    schema_files = save_tools_schemas(tools.tools)
                    print(f"✓ Schema 定义已保存到 {SCHEMA_DIR} 文件夹")
                    print(f"  共 {len(schema_files)} 个工具，每个工具单独保存为一个文件")
                    if len(schema_files) <= 10:
                        print("\n保存的文件:")
                        for f in schema_files:
                            print(f"  - {f.name}")
                    else:
                        print(f"\n前 5 个文件:")
                        for f in schema_files[:5]:
                            print(f"  - {f.name}")
                        print(f"  ... 还有 {len(schema_files) - 5} 个文件")
                    input("\n按 Enter 键继续...")
                    continue
                elif main_choice == "5":
                    # 导出单个工具 Schema 定义
                    print("\n可用工具:")
                    for idx, t in enumerate(tools.tools):
                        print(f"  {idx + 1}. {t.name} - {t.description or '(无描述)'}")
                    
                    try:
                        tool_choice = input("\n选择要导出的工具编号: ").strip()
                        tool_idx = int(tool_choice) - 1
                        if 0 <= tool_idx < len(tools.tools):
                            selected_tool = tools.tools[tool_idx]
                            print(f"\n正在导出工具 '{selected_tool.name}' 的 Schema 定义...")
                            schema_file = save_single_tool_schema(selected_tool)
                            print(f"✓ Schema 定义已保存到: {schema_file}")
                            
                            # 询问是否查看
                            view_detail = input("\n是否查看 Schema 内容? (y/N): ").strip().lower()
                            if view_detail in ('y', 'yes'):
                                tool_schema = get_tool_schemas(selected_tool)
                                print("\n" + "="*60)
                                print(f"工具: {tool_schema['name']}")
                                print("="*60)
                                print(f"描述: {tool_schema['description']}")
                                print("\n输入 Schema (inputSchema):")
                                print(json.dumps(tool_schema['inputSchema'], indent=2, ensure_ascii=False))
                                if tool_schema['outputSchema']:
                                    print("\n输出 Schema (outputSchema):")
                                    print(json.dumps(tool_schema['outputSchema'], indent=2, ensure_ascii=False))
                                else:
                                    print("\n输出 Schema: 未定义")
                        else:
                            print("无效的选择")
                    except (ValueError, IndexError):
                        print("无效的选择")
                    
                    input("\n按 Enter 键继续...")
                    continue
                elif main_choice != "1":
                    print("无效的选择")
                    continue
                
                # 调用工具
                print("\n" + "="*60)
                print("Available tools and parameters:")
                print("="*60)
                for idx, t in enumerate(tools.tools):
                    print(f"\n{idx + 1}. {t.name} - {t.description}")
                    args_schema = get_tool_parameters(t)
                    if args_schema:
                        print_schema(args_schema, indent=1)
                    else:
                        print("  (no parameters)")

                print("\n" + "="*60)
                choice = input("\nEnter tool number to call (or 'b' to back): ").strip()
                
                # 检查是否返回
                if choice.lower() in ('b', 'back'):
                    continue

                try:
                    tool_idx = int(choice) - 1
                    selected_tool = tools.tools[tool_idx]
                except (ValueError, IndexError):
                    print("Invalid choice, please try again")
                    continue

                print(f"\nSelected tool: {selected_tool.name}")

                args_schema = get_tool_parameters(selected_tool)
                if not args_schema:
                    print("此工具没有参数")
                    args = {}
                else:
                    # 交互式逐个输入参数
                    args = interactive_input_args(args_schema)
                    print("\n最终参数 (JSON):")
                    print(json.dumps(args, indent=2, ensure_ascii=False))

                print(f"\nCalling tool '{selected_tool.name}'...")
                result = None
                error = None
                try:
                    result = await session.call_tool(name=selected_tool.name, arguments=args)
                    print("\nTool call result:")
                    pprint(result)
                    
                    # 检查返回结果中的 code 是否为 500
                    is_code_500, code_500_error = check_result_code_500(result)
                    
                    if is_code_500:
                        # code 为 500，保存为错误记录
                        print(f"\n⚠️  检测到返回码 500: {code_500_error}")
                        try:
                            record_file = save_tool_call_record(
                                selected_tool.name, 
                                args, 
                                result, 
                                code_500_error
                            )
                            print(f"✗ 错误记录已保存到: {record_file}")
                        except Exception as save_error:
                            print(f"❌ 保存错误记录失败: {save_error}")
                            import traceback
                            traceback.print_exc()
                    else:
                        # 保存成功记录
                        record_file = save_tool_call_record(selected_tool.name, args, result, None)
                        print(f"\n✓ 记录已保存到: {record_file}")
                except Exception as e:
                    error = str(e)
                    print(f"\nError calling tool: {e}")
                    
                    # 检查是否是 schema 验证错误
                    is_validation_error = "Invalid structured content" in error or "not valid under any of the given schemas" in error
                    
                    if is_validation_error:
                        # 尝试通过底层调用获取返回值（绕过验证）
                        raw_result = None
                        try:
                            from mcp import types
                            # 使用 send_request 直接调用，绕过 call_tool 的验证
                            raw_result = await session.send_request(
                                types.ClientRequest(
                                    types.CallToolRequest(
                                        params=types.CallToolRequestParams(
                                            name=selected_tool.name, 
                                            arguments=args
                                        ),
                                    )
                                ),
                                types.CallToolResult,
                            )
                        except Exception as inner_e:
                            # 如果底层调用也失败，记录内部错误
                            error = f"{error}\n[内部错误: 无法获取原始返回数据: {inner_e}]"
                        
                        # 保存验证错误记录（包含原始返回数据）
                        record_file = save_tool_call_record(
                            selected_tool.name, 
                            args, 
                            None, 
                            error, 
                            raw_data=raw_result,
                            validation_error=True
                        )
                        print(f"\n⚠️  Schema 验证失败，详细数据已保存到: {record_file}")
                    else:
                        # 非验证错误，只保存错误
                        record_file = save_tool_call_record(selected_tool.name, args, None, error)
                        print(f"\n✗ 错误记录已保存到: {record_file}")
                
                # 询问是否继续
                print("\n" + "-"*60)
                continue_choice = input("Continue? (Y/n): ").strip().lower()
                if continue_choice in ('n', 'no'):
                    continue


if __name__ == "__main__":
    asyncio.run(main())
