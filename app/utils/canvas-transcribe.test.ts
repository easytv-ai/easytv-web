import { describe, expect, it } from 'vitest'
import { isDiarizeModel, normalizeTranscribeLanguage, pickTranscribeModel } from './canvas-transcribe'

describe('normalizeTranscribeLanguage', () => {
  it('只认后端支持的语种，其余回落 auto', () => {
    expect(normalizeTranscribeLanguage('zh')).toBe('zh')
    expect(normalizeTranscribeLanguage(' EN ')).toBe('en')
    expect(normalizeTranscribeLanguage('de')).toBe('auto')
    expect(normalizeTranscribeLanguage(null)).toBe('auto')
  })
})

describe('pickTranscribeModel', () => {
  const models = ['gpt-4o-transcribe-diarize', 'gpt-4o-mini-transcribe', 'gpt-4o-transcribe']
  it('不区分说话人时优先非 diarize 模型', () => {
    expect(pickTranscribeModel(models, false)).toBe('gpt-4o-mini-transcribe')
    expect(pickTranscribeModel(['gpt-4o-transcribe-diarize'], false)).toBe('gpt-4o-transcribe-diarize')
  })
  it('区分说话人时挑 diarize 模型，没有就空串', () => {
    expect(pickTranscribeModel(models, true)).toBe('gpt-4o-transcribe-diarize')
    expect(pickTranscribeModel(['gpt-4o-mini-transcribe'], true)).toBe('')
  })
  it('忽略错误的合成、实时语音配置', () => {
    const wrong = ['qwen-audio-3.0-tts-plus', 'qwen-audio-3.0-realtime-plus']
    expect(pickTranscribeModel(wrong, false)).toBe('')
    expect(pickTranscribeModel([...wrong, 'whisper-1'], false, wrong[0])).toBe('whisper-1')
  })
  it('清单为空时不选择模型', () => {
    expect(pickTranscribeModel([], false)).toBe('')
    expect(isDiarizeModel('GPT-4o-Transcribe-Diarize')).toBe(true)
  })
})

it('优先选运营指定模型，能力不符或模型不可用时按可选列表回退', () => {
  const models = ['a', 'b', 'c-diarize', 'd-diarize']
  expect(pickTranscribeModel(models, false, 'b')).toBe('b')
  expect(pickTranscribeModel(models, true, 'b')).toBe('c-diarize')
  expect(pickTranscribeModel(models, true, 'd-diarize')).toBe('d-diarize')
  expect(pickTranscribeModel(models, false, 'offline')).toBe('a')
})
