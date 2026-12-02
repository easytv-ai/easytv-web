/** 风格库固定场景分类。推荐是前台的全部流，不作为分类入库。 */
export const STYLE_CATEGORIES = [
  '摄影写真',
  '电商营销',
  '动漫游戏',
  '风格插画',
  '平面设计',
  '建筑及室内设计',
  '创意玩法',
  '文创周边',
] as const

/** 空 models 表示全部图片模型；选了具体模型时，未绑定的风格也算命中。 */
export function styleMatchesModel(models: string[] | undefined, model: string) {
  const id = model.trim()
  if (!id)
    return true
  if (!models || models.length === 0)
    return true
  return models.includes(id)
}
