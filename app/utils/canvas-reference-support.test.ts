import { describe, expect, it } from 'vitest'
import { canvasActiveVideoMode, canvasModeLimitText, canvasRefInputAllowed, canvasRefSupport, canvasThumbIssue, canvasVideoModes, canvasVideoSelection, filterCanvasModeInputs, filterUnsupportedRefInputs, firstFrameExcludedRoles, type CanvasRefSupport, type CanvasVideoModeId } from './canvas-reference-support'

describe('canvasRefSupport', () => {
  it('Kling 只有首尾帧和参考图时，参考视频不支持', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                type: 'array',
                items: {
                  properties: {
                    type: { enum: ['image'] },
                    role: { enum: ['first_frame', 'last_frame', 'reference_image'] },
                  },
                },
              },
            },
          },
        },
      },
    })
    expect(support.known).toBe(true)
    expect(support.roles.has('first_frame')).toBe(true)
    expect(support.roles.has('last_frame')).toBe(true)
    expect(support.roles.has('reference_image')).toBe(true)
    expect(support.roles.has('reference_video')).toBe(false)
    expect(support.roles.has('reference_audio')).toBe(false)
  })

  it('role 里有 reference_video 才收参考视频', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                items: {
                  properties: {
                    role: { enum: ['first_frame', 'reference_image', 'reference_video', 'reference_audio'] },
                  },
                },
              },
            },
          },
        },
      },
    })
    expect(support.roles.has('reference_video')).toBe(true)
    expect(support.roles.has('last_frame')).toBe(false)
  })

  it('只声明 type=video 时推出参考视频，不带首尾帧', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: { items: { properties: { type: { enum: ['video'] } } } },
            },
          },
        },
      },
    })
    expect([...support.roles]).toEqual(['reference_video'])
  })

  it('素材表没有枚举时按全部图片视频音频槽', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: { properties: { input_references: { type: 'array' } } },
        },
      },
    })
    expect(support.roles.size).toBe(5)
  })

  it('详情没到时不下结论', () => {
    expect(canvasRefSupport({ kind: 'video', detail: null }).known).toBe(false)
  })

  it('图片模型按 image_input：none 不收参考图，url 只收参考图', () => {
    const none = canvasRefSupport({ kind: 'image', imageInput: 'none' })
    expect(none.known).toBe(true)
    expect(none.roles.size).toBe(0)
    const url = canvasRefSupport({ kind: 'image', imageInput: 'url' })
    expect(url.roles.has('reference_image')).toBe(true)
    expect(url.roles.has('reference_video')).toBe(false)
    expect(url.maxCount.reference_image).toBeUndefined()
  })

  it('图片参考图张数读 images 数组：1-3、up to 14、maxItems', () => {
    const qwen = canvasRefSupport({
      kind: 'image',
      imageInput: 'url',
      detail: {
        params: {
          image: {
            properties: {
              images: {
                type: 'array',
                description: 'Input image URL or Base64, 1-3 images; omit for text-to-image',
              },
            },
          },
        },
      },
    })
    expect(qwen.maxCount.reference_image).toBe(3)
    const seedream = canvasRefSupport({
      kind: 'image',
      imageInput: 'url',
      detail: {
        params: {
          image: {
            properties: {
              images: {
                type: 'array',
                description: 'Array of reference images, up to 14 images with Seedream 4.5',
              },
            },
          },
        },
      },
    })
    expect(seedream.maxCount.reference_image).toBe(14)
    const explicit = canvasRefSupport({
      kind: 'image',
      imageInput: 'url',
      detail: {
        params: {
          image: {
            properties: {
              images: { type: 'array', maxItems: 3, description: 'up to 14 images' },
            },
          },
        },
      },
    })
    expect(explicit.maxCount.reference_image).toBe(3)
    const byLength = canvasRefSupport({
      kind: 'image',
      imageInput: 'url',
      detail: {
        params: {
          image: {
            properties: {
              images: { type: 'array', max_length: 14 },
            },
          },
        },
      },
    })
    expect(byLength.maxCount.reference_image).toBe(14)
    const inputs = Array.from({ length: 5 }, (_, i) => ({ asset_id: i + 1, role: 'image' }))
    expect(filterCanvasModeInputs(inputs, 'reference', qwen)).toHaveLength(3)
    expect(canvasThumbIssue({ mode: 'imageRef', kind: 'image', index: 2, support: qwen })).toBe('')
    expect(canvasThumbIssue({ mode: 'imageRef', kind: 'image', index: 3, support: qwen })).toBe('参考图最多 3 个')
    const qwenZh = canvasRefSupport({
      kind: 'image',
      imageInput: 'url',
      detail: {
        params: {
          image: {
            properties: {
              images: {
                type: 'array',
                description: '输入图像URL或Base64（data:{MIME};base64,前缀），1-3张，不传为文生图',
              },
            },
          },
        },
      },
    })
    expect(qwenZh.maxCount.reference_image).toBe(3)
    expect(canvasThumbIssue({ mode: 'imageRef', kind: 'image', index: 3, support: qwenZh })).toBe('参考图最多 3 个')
  })
})

describe('filterUnsupportedRefInputs', () => {
  it('不支持参考视频时拿掉 reference_video，参考图留下', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                items: { properties: { role: { enum: ['reference_image'] } } },
              },
            },
          },
        },
      },
    })
    const inputs = filterUnsupportedRefInputs([
      { asset_id: 1, role: 'reference' },
      { asset_id: 2, role: 'reference_video' },
      { asset_id: 3, role: 'mask' },
    ], support)
    expect(inputs.map(item => item.role)).toEqual(['reference', 'mask'])
    expect(canvasRefInputAllowed(support, 'reference_video')).toBe(false)
  })

  it('还不知道能力时原样提交', () => {
    const support = canvasRefSupport({ kind: 'video', detail: null })
    const inputs = [{ asset_id: 2, role: 'reference_video' }]
    expect(filterUnsupportedRefInputs(inputs, support)).toEqual(inputs)
  })
})

function wanDetail() {
  return {
    kind: 'video' as const,
    detail: {
      params: {
        video: {
          properties: {
            input_references: {
              media_constraints: {
                reference_image: { max_count: 10 },
                reference_video: { max_count: 5 },
                reference_audio: { max_count: 5 },
                first_frame: { max_count: 1 },
                last_frame: { max_count: 1 },
              },
              items: {
                properties: {
                  role: { enum: ['first_frame', 'last_frame', 'reference_image', 'reference_video', 'reference_audio'] },
                },
              },
            },
          },
        },
      },
    },
  }
}

describe('canvasVideoModes', () => {
  it('万相这种图、视频、音频都能挂的模型，是文生视频、全能参考、首尾帧、视频续写', () => {
    const support = canvasRefSupport(wanDetail())
    expect(canvasVideoModes({ support, nativeAudio: true })).toEqual(['t2v', 'reference', 'fl2v', 'extend', 'talking'])
    expect(support.maxCount).toEqual({
      reference_image: 10,
      reference_video: 5,
      reference_audio: 5,
      first_frame: 1,
      last_frame: 1,
    })
  })

  it('只有参考图、没有参考视频的模型列图片参考，不列全能参考和视频续写', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                items: { properties: { role: { enum: ['first_frame', 'last_frame', 'reference_image'] } } },
              },
            },
          },
        },
      },
    })
    expect(canvasVideoModes({ support, nativeAudio: false })).toEqual(['t2v', 'imageRef', 'fl2v'])
  })

  it('只有首帧、没有尾帧时列图生视频', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                items: { properties: { role: { enum: ['first_frame'] } } },
              },
            },
          },
        },
      },
    })
    expect(canvasVideoModes({ support })).toEqual(['t2v', 'i2v'])
  })

  it('没有素材槽时只有文生视频，能出声再多口播', () => {
    const support = canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: { properties: { prompt: { type: 'string' } } },
        },
      },
    })
    expect(support.known).toBe(true)
    expect(support.roles.size).toBe(0)
    expect(canvasVideoModes({ support, nativeAudio: true })).toEqual(['t2v', 'talking'])
  })

  it('换成没有全能参考的模型时，选中项落到文生视频；只剩参考图时落到图片参考', () => {
    expect(canvasActiveVideoMode('reference', ['t2v'])).toBe('t2v')
    expect(canvasActiveVideoMode('reference', ['t2v', 'imageRef', 'fl2v'])).toBe('imageRef')
    expect(canvasActiveVideoMode('reference', ['t2v', 'reference', 'fl2v'])).toBe('reference')
    expect(canvasActiveVideoMode('extend', ['t2v', 'fl2v'])).toBe('t2v')
    expect(canvasActiveVideoMode('fl2v', ['t2v', 'i2v', 'reference'])).toBe('i2v')
    expect(canvasActiveVideoMode('fl2v', ['t2v', 'fl2v'])).toBe('fl2v')
  })

  it('详情未到时不猜首尾帧', () => {
    const support = canvasRefSupport({ kind: 'video', detail: null })
    expect(canvasVideoModes({ support, nativeAudio: true, videoReference: true })).toEqual(['t2v', 'reference', 'extend', 'talking'])
    expect(canvasVideoModes({ support })).toEqual(['t2v'])
  })
})

describe('canvasVideoSelection', () => {
  const first: CanvasRefSupport = { known: true, roles: new Set(['first_frame']), maxCount: {} }
  const refs: CanvasRefSupport = { known: true, roles: new Set(['reference_image']), maxCount: { reference_image: 2 } }
  const wan = canvasRefSupport(wanDetail())
  const image = { kind: 'image', key: 'upload:a' }
  const linked = { kind: 'image', key: 'edge:b' }
  function select(support: CanvasRefSupport, media: typeof image[], current: CanvasVideoModeId = 't2v', automatic?: string) {
    return canvasVideoSelection({ current, automatic, modes: canvasVideoModes({ support, nativeAudio: true }), support, media })
  }

  it('上传和连线按模型帧槽切换，只有参考图时也能添加', () => {
    expect(select(first, [])).toEqual({ mode: 't2v', automatic: false })
    expect(select(first, [image])).toEqual({ mode: 'i2v', automatic: true })
    expect(select(wan, [linked])).toEqual({ mode: 'fl2v', automatic: true })
    expect(select(wan, [linked, image]).mode).toBe('fl2v')
    expect(select(wan, [linked, image, image]).mode).toBe('reference')
    expect(select(refs, [image]).mode).toBe('imageRef')
    expect(select({ ...refs, roles: new Set(['reference_image', 'reference_video']) }, [image]).mode).toBe('reference')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 0, support: refs })).toBe('')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 2, support: refs })).toBe('参考图最多 2 个')
  })

  it('移除图片只还原自动选择，保留手动选择、单独尾帧和口播', () => {
    expect(select(first, [], 'i2v', 'i2v').mode).toBe('t2v')
    expect(select(first, [], 'i2v').mode).toBe('i2v')
    expect(select(wan, [{ ...image, key: 'last' }], 'fl2v', 'fl2v').mode).toBe('fl2v')
    expect(select(wan, [image], 'reference').mode).toBe('reference')
    expect(select(wan, [image], 'talking').mode).toBe('talking')
    expect(select(refs, [image], 'fl2v', 'fl2v').mode).toBe('imageRef')
  })

  it('模型详情待加载时保留帧模式，纯文生模型拒收图片', () => {
    const pending = canvasRefSupport({ kind: 'video' })
    expect(select(pending, [image], 'fl2v').mode).toBe('fl2v')
    expect(select(pending, [image]).mode).toBe('t2v')
    const text: CanvasRefSupport = { known: true, roles: new Set(), maxCount: {} }
    expect(select(text, [image]).mode).toBe('t2v')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 0, support: text })).toBe('canvas.workspace.modelNoRefImage')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 1, support: first })).toBe('图生视频只吃一张图')
  })
})

describe('canvas mode associations', () => {
  it('全能参考按上限裁掉多出来的图和视频，首尾帧模式丢掉参考视频', () => {
    const support = canvasRefSupport(wanDetail())
    const many = [
      ...Array.from({ length: 11 }, (_, i) => ({ asset_id: i + 1, role: 'reference' })),
      ...Array.from({ length: 6 }, (_, i) => ({ asset_id: 20 + i, role: 'reference_video' })),
      { asset_id: 40, role: 'reference_audio' },
      { asset_id: 41, role: 'mask' },
    ]
    const kept = filterCanvasModeInputs(many, 'reference', support)
    expect(kept.filter(item => item.role === 'reference')).toHaveLength(10)
    expect(kept.filter(item => item.role === 'reference_video')).toHaveLength(5)
    expect(kept.some(item => item.role === 'reference_audio')).toBe(true)
    expect(kept.some(item => item.role === 'mask')).toBe(true)
    expect(canvasModeLimitText('reference', support)).toBe('参考图最多 10 张，参考视频最多 5 段，参考音频最多 5 段')

    const frames = filterCanvasModeInputs([
      { asset_id: 1, role: 'first_frame' },
      { asset_id: 2, role: 'last_frame' },
      { asset_id: 3, role: 'reference_video' },
    ], 'fl2v', support)
    expect(frames.map(item => item.role)).toEqual(['first_frame', 'last_frame'])
  })

  it('从文生视频选多张图按目标模式校验，视频仍按原模式限制', () => {
    const support = canvasRefSupport(wanDetail())
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 0, support })).toBe('')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 1, support })).toBe('')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'image', index: 10, support })).toBe('参考图最多 10 个')
    expect(canvasThumbIssue({ mode: 't2v', kind: 'video', index: 0, support })).toBe('文生视频不收参考视频')
    expect(canvasThumbIssue({ mode: 'imageRef', kind: 'video', index: 0, support: canvasRefSupport({
      kind: 'video',
      detail: {
        params: {
          video: {
            properties: {
              input_references: {
                items: { properties: { role: { enum: ['reference_image'] } } },
              },
            },
          },
        },
      },
    }) })).toBe('图片参考不收参考视频')
  })
})

describe('firstFrameExcludedRoles', () => {
  it('万相读出首帧不能和参考素材一起交', () => {
    const excluded = firstFrameExcludedRoles({
      params: {
        video: {
          properties: {
            input_references: {
              media_constraints: {
                first_frame: { excludes: ['reference_image', 'reference_video'] },
              },
            },
          },
        },
      },
    })
    expect(excluded).toEqual(new Set(['reference_image', 'reference_video']))
  })

  it('没写互斥时不下结论', () => {
    expect(firstFrameExcludedRoles({
      params: { video: { properties: { input_references: { type: 'array' } } } },
    })).toBeNull()
  })
})
