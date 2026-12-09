const collectiblesCategoryIconBaseUrl =
  'https://static.cx.metamask.io/collectibles/category-icons';

export function packCategoryIconUrlFromKey(iconKey: string) {
  return `${collectiblesCategoryIconBaseUrl}/${iconKey}.svg`;
}
