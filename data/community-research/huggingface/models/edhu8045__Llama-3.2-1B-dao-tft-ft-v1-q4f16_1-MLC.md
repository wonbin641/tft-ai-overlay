# [HF Model] edhu8045/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC

- **URL**: https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC
- **다운로드 / 좋아요**: 16 / ♥ 1
- **최근 수정**: 2026-11-24
- **파이프라인**: -
- **아키텍처**: -
- **포함 파일 (32개)**: .gitattributes, LICENSE.txt, README.md, USE_POLICY.md, dao-training.json, mlc-chat-config.json, ndarray-cache.json, params_shard_0.bin, params_shard_1.bin, params_shard_10.bin, params_shard_11.bin, params_shard_12.bin, params_shard_13.bin, params_shard_14.bin, params_shard_15.bin

---

---
license: llama3.2
base_model: meta-llama/Llama-3.2-1B-Instruct
tags: [mlc-llm, web-llm]
---

# Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC

**Built with Llama.** A LoRA fine-tune of Llama 3.2 1B Instruct for the Dao TFT game tracker: it turns
a Teamfight Tactics player's message into a JSON update for the tracker. It is trained on synthetic
data (data v1) with the app's own prompt (prompt-v1), and converted to `q4f16_1`
MLC weights for WebLLM. It translates the player's words only; it is not a source of game facts, and the
app validates every output. Config and tokenizer are those of [mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC](https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC).
Training settings, data version and losses are in `dao-training.json`.

Llama 3.2 is licensed under the Llama 3.2 Community License, Copyright © Meta Platforms, Inc.
All Rights Reserved. See LICENSE.txt and USE_POLICY.md.
