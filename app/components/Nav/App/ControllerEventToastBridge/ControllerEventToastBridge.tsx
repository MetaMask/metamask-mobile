import { useEffect, useRef } from 'react';

import Engine from '../../../../core/Engine';

import type {
  ControllerEventToastBridgeProps,
  ToastRegistration,
} from './ControllerEventToastBridge.types';

interface ControllerMessengerLike {
  subscribe: (eventName: string, handler: (payload: unknown) => void) => void;
  unsubscribe: (eventName: string, handler: (payload: unknown) => void) => void;
}

const ControllerEventToastBridge = ({
  registrations,
}: ControllerEventToastBridgeProps) => {
  const unsubscribeHandlersRef = useRef<(() => void)[]>([]);
  const controllerMessenger =
    Engine.controllerMessenger as unknown as ControllerMessengerLike;

  useEffect(() => {
    const cleanupPrevious = () => {
      unsubscribeHandlersRef.current.forEach((fn) => fn());
      unsubscribeHandlersRef.current = [];
    };

    cleanupPrevious();

    unsubscribeHandlersRef.current = registrations.map(
      ({ eventName, handler }: ToastRegistration) => {
        const subscriptionHandler = (payload: unknown) => {
          handler(payload);
        };

        controllerMessenger.subscribe(eventName, subscriptionHandler);

        return () =>
          controllerMessenger.unsubscribe(eventName, subscriptionHandler);
      },
    );

    return cleanupPrevious;
  }, [controllerMessenger, registrations]);

  return null;
};

export default ControllerEventToastBridge;
