"""TM-025 Control Center.

  (no args)  start the background service (tray) if needed and open the window
  --tray     start only the background service (used at Windows sign-in)
  --ui       the control window process (started by the service)
"""
import sys


def main():
    import updater
    updated = updater.startup(sys.argv)        # after a self-update: wait for the old version, tidy up
    if "--ui" in sys.argv:
        import control_ui
        control_ui.main()
    else:
        import service
        service.JUST_UPDATED = updated
        service.main(open_ui="--tray" not in sys.argv)


if __name__ == "__main__":
    main()
