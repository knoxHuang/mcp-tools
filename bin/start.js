#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// 常量定义
const VENV_ACTIVATE_PATH = path.join(__dirname, '..', 'venv', 'bin', 'activate');
const VENV_PYTHON_PATH = path.join(__dirname, '..', 'venv', 'bin', 'python3');
const MAIN_PY_PATH = path.join(__dirname, '..', 'main.py');
const PROJECT_ROOT = path.join(__dirname, '..');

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
 * 执行 npm run start:mcp-debug
 */
async function runMcpDebug() {
  console.log('🚀 执行 npm run start:mcp-debug...');
  try {
    await executeCommand('npm', ['run', 'start:mcp-debug']);
    console.log('✅ npm run start:mcp-debug 执行完成\n');
  } catch (error) {
    console.error('❌ npm run start:mcp-debug 执行失败:', error.message);
    throw error;
  }
}

/**
 * 激活虚拟环境并执行 Python 脚本
 */
async function activateVenvAndRunPython() {
  console.log('🐍 激活虚拟环境并执行 Python 脚本...');
  
  // 检查虚拟环境是否存在
  if (!fs.existsSync(VENV_ACTIVATE_PATH)) {
    throw new Error(`虚拟环境不存在: ${VENV_ACTIVATE_PATH}`);
  }

  // 检查 main.py 是否存在
  if (!fs.existsSync(MAIN_PY_PATH)) {
    throw new Error(`main.py 不存在: ${MAIN_PY_PATH}`);
  }

  // 检查虚拟环境中的 Python 是否存在
  const useVenvPython = fs.existsSync(VENV_PYTHON_PATH);
  
  if (useVenvPython) {
    // 方式 1: 直接使用虚拟环境中的 Python（推荐，更可靠）
    console.log('   使用虚拟环境中的 Python 解释器...');
    try {
      await executeCommand(VENV_PYTHON_PATH, [MAIN_PY_PATH]);
      console.log('✅ Python 脚本执行完成');
    } catch (error) {
      console.error('❌ Python 脚本执行失败:', error.message);
      throw error;
    }
  } else {
    // 方式 2: 使用 source 激活虚拟环境后执行（备用方案）
    console.log('   通过 source 激活虚拟环境...');
    // 使用引号包裹路径，确保路径中的特殊字符被正确处理
    const activatePath = VENV_ACTIVATE_PATH.replace(/'/g, "'\\''");
    const mainPyPath = MAIN_PY_PATH.replace(/'/g, "'\\''");
    const shellScript = `source '${activatePath}' && python3 '${mainPyPath}'`;
    
    try {
      // 使用当前 shell（zsh/bash）来执行
      const shell = process.env.SHELL || '/bin/bash';
      await executeCommand(shell, ['-c', shellScript]);
      console.log('✅ Python 脚本执行完成');
    } catch (error) {
      console.error('❌ Python 脚本执行失败:', error.message);
      throw error;
    }
  }
}

/**
 * 主函数
 */
async function main() {
  // 获取命令行参数（mcp-project-path）
  const mcpProjectPath = process.argv[2];
  
  if (mcpProjectPath) {
    console.log(`📦 MCP Project 路径: ${mcpProjectPath}`);
    // 这里可以根据需要设置环境变量或使用该路径
    process.env.MCP_PROJECT_PATH = mcpProjectPath;
  }

  try {
    // 步骤 1: 执行 npm run start:mcp-debug
    await runMcpDebug();

    // 步骤 2: 激活虚拟环境并执行 Python 脚本
    await activateVenvAndRunPython();

    console.log('\n🎉 所有步骤执行完成！');
  } catch (error) {
    console.error('\n💥 执行过程中出现错误:', error.message);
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

module.exports = { main, runMcpDebug, activateVenvAndRunPython };

