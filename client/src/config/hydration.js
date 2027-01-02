// Some static hosts serve index.html for every deep link. That markup only matches "/".
export function shouldHydrate(root, pathname) {
  return root.hasChildNodes() && root.dataset.prerenderedRoute === pathname
}
