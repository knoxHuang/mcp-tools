#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// 常量定义
const VENV_PYTHON_PATH = path.join(__dirname, '..', 'venv', 'bin', 'python3');
const VISUALIZER_SERVER_PATH = path.join(__dirname, '..', 'visualizer_server.py');
const PROJECT_ROOT = path.join(__dirname, '..');

// MCP 服务器相关
let mcpServerProcess = null;

/**
 * 执行 shell 命令
 * @param {string} command - 要执行的命令
 * @param {Array<string>} args - 命令参数
 * @param {Object} options - 执行选项
 * @returns {Promise<void>}
 */
function executeCommand(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: true,
      cwd: PROJECT_ROOT,
      ...options
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`命令执行失败，退出码: ${code}`));
      }
    });

    child.on('error', (error) => {
      reject(error);
    });
  });
}

/**
 * 启动 MCP 服务器（后台运行）
 */
function startMcpServer() {
  return new Promise((resolve, reject) => {
    console.log('🚀 启动 MCP 服务器...');
    
    // 启动 npm run start:mcp-debug 在后台运行
    mcpServerProcess = spawn('npm', ['run', 'start:mcp-debug'], {
      stdio: 'pipe',
      shell: true,
      cwd: process.env.MCP_PROJECT_PATH,
      detached: false
    });

    let output = '';
    mcpServerProcess.stdout.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stdout.write(text);
    });

    mcpServerProcess.stderr.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stderr.write(text);
    });

    mcpServerProcess.on('error', (error) => {
      console.error('❌ MCP 服务器启动失败:', error.message);
      reject(error);
    });

    // 等待一段时间确保服务器启动
    setTimeout(() => {
      console.log('✅ MCP 服务器已启动\n');
      resolve();
    }, 2000);
  });
}

/**
 * 停止 MCP 服务器
 */
function stopMcpServer() {
  if (mcpServerProcess) {
    console.log('🛑 停止 MCP 服务器...');
    mcpServerProcess.kill();
    mcpServerProcess = null;
  }
}

/**
 * 启动可视化服务器
 */
async function startVisualizer() {
  console.log('🎨 启动 MCP Tools Records 可视化服务器...');
  
  // 检查虚拟环境中的 Python 是否存在
  if (!fs.existsSync(VENV_PYTHON_PATH)) {
    throw new Error(`虚拟环境中的 Python 不存在: ${VENV_PYTHON_PATH}`);
  }

  // 检查 visualizer_server.py 是否存在
  if (!fs.existsSync(VISUALIZER_SERVER_PATH)) {
    throw new Error(`visualizer_server.py 不存在: ${VISUALIZER_SERVER_PATH}`);
  }

  console.log('📡 服务器将在 http://localhost:8000 启动');
  console.log('🌐 在浏览器中访问 http://localhost:8000 查看可视化界面\n');
  console.log('按 Ctrl+C 停止服务器\n');

  try {
    // 直接使用虚拟环境中的 Python 解释器执行脚本
    await executeCommand(VENV_PYTHON_PATH, [VISUALIZER_SERVER_PATH]);
  } catch (error) {
    console.error('❌ 启动可视化服务器失败:', error.message);
    process.exit(1);
  }
}

// 主函数
async function main() {
  // 获取命令行参数（mcp-project-path）
  const mcpProjectPath = process.argv[2];
  
  if (!mcpProjectPath) {
    console.error('❌ 错误: 缺少必需参数');
    console.error('');
    console.error('用法: npm run visualizer <mcp-project-path>');
    console.error('');
    console.error('示例:');
    console.error('  npm run visualizer \'/Users/xxxx/xxxx/mcp-project\'');
    console.error('');
    process.exit(1);
  }

  console.log(`📦 MCP Project 路径: ${mcpProjectPath}`);
  // 设置环境变量供后续使用
  process.env.MCP_PROJECT_PATH = mcpProjectPath;

  try {
    // 步骤 1: 启动 MCP 服务器
    await startMcpServer();

    // 步骤 2: 启动可视化服务器
    // 处理退出信号，确保清理 MCP 服务器进程
    process.on('SIGINT', () => {
      console.log('\n\n收到退出信号，正在清理...');
      stopMcpServer();
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      console.log('\n\n收到终止信号，正在清理...');
      stopMcpServer();
      process.exit(0);
    });

    await startVisualizer();
  } catch (error) {
    console.error('💥 执行过程中出现错误:', error.message);
    stopMcpServer();
    process.exit(1);
  }
}

// 执行主函数
if (require.main === module) {
  main().catch((error) => {
    console.error('未处理的错误:', error);
    process.exit(1);
  });
}

module.exports = { main, startVisualizer };

