import { checkSessionDatabase } from './bootstrap/checkSessionDatabase.js'
import { supabase } from './lib/supabase.js'
import { createFitPulseApp } from './bootstrap/createFitPulseApp.js'

const { app, port, host, accountSeedWorkflow, startReminders, startPulsyAlerts } = createFitPulseApp()

// Verify protected-route storage before seeding or accepting traffic.
export const serverReady = checkSessionDatabase(supabase)
  .then(() => accountSeedWorkflow.run())
  .then(() => {
    const server = app.listen(port, host, () => {
      console.log(`FitPulse API listening on ${port}`)
      server.once('close', startPulsyAlerts())
      try {
        server.once('close', startReminders())
      } catch (error) {
        // A mail configuration problem must leave the rest of the API available.
        console.error('Automatic membership reminders paused:', error.message)
      }
    })
    return server
  })
  .catch((error) => {
    console.error('Failed to start FitPulse API:', error.message)
    process.exit(1)
  })
