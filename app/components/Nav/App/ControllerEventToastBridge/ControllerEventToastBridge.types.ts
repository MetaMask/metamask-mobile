export interface ToastRegistration {
  eventName: string;
  handler: (payload: unknown) => void;
}

export interface ControllerEventToastBridgeProps {
  registrations: ToastRegistration[];
}
