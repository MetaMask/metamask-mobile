// Temporary compatibility re-export; delete once callers import #app/features/Collectibles.
export {
  COLLECTIBLES_CONTROLLER_NAME,
  CollectiblesController,
  getDefaultCollectiblesControllerState,
  type CollectiblesControllerActions,
  type CollectiblesControllerEvents,
  type CollectiblesControllerMessenger,
  type CollectiblesControllerState,
} from '#app/features/Collectibles/controllers/CollectiblesController';
