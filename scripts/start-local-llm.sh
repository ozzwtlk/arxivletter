#!/usr/bin/env bash
# Launch Qwen4-35B-A3B via llama.cpp (Vulkan); one server can serve both arXivletter and AXIOM.
set -euo pipefail
LLAMA_DIR="${ARXIVLETTER_LLAMA_DIR:-$HOME/.local/opt/llama.cpp-b13024/llama-b13024}"
MODEL_DIR="$HOME/.local/share/llm/models/Qwen4-35B-A3B"
DEFAULT_MODEL="$MODEL_DIR/UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf"
MODEL="${ARXIVLETTER_MODEL:-$DEFAULT_MODEL}"
PORT="${ARXIVLETTER_LLM_PORT:-8081}"
CTX="${ARXIVLETTER_LLM_CTX:-32768}"
PAR="${ARXIVLETTER_LLM_PARALLEL:-2}"
ALIAS="${ARXIVLETTER_LOCAL_MODEL:-qwen4-35b-a3b-q4kxl}"
MMPROJ="${ARXIVLETTER_MMPROJ:-}"
EXTRA=()
if [[ "$MODEL" == "$DEFAULT_MODEL" ]]; then
  MMPROJ="${MMPROJ:-$MODEL_DIR/mmproj-F16.gguf}"
  # Keep the large per-layer token table on the CPU/SSD; leave VRAM for active weights and context.
  EXTRA+=(--load-mode mmap --lazy-mode on -ot per_layer_token_embd=CPU)
fi
installed() {
  [[ -x "$LLAMA_DIR/llama-server" && -f "$MODEL" ]] || return 1
  [[ "$MODEL" != "$DEFAULT_MODEL" || -f "${MODEL/-00001-of-/-00002-of-}" ]] || return 1
  [[ -z "$MMPROJ" || -f "$MMPROJ" ]]
}
# `./arxivletter worker` skips local startup on machines without the model.
if [[ "${1:-}" == "--check" ]]; then
  installed
  exit
fi
installed || { echo 'Local model files incomplete. Check ARXIVLETTER_MODEL, ARXIVLETTER_LLAMA_DIR, and ARXIVLETTER_MMPROJ.' >&2; exit 1; }
[[ -z "$MMPROJ" ]] || EXTRA+=(--mmproj "$MMPROJ")
exec "$LLAMA_DIR/llama-server" -m "$MODEL" --host 127.0.0.1 --port "$PORT" \
  -c "$CTX" -np "$PAR" --fit on -fa on --jinja --alias "$ALIAS" "${EXTRA[@]}" "$@"
