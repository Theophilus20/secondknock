# Small solar lamp: fault-finding sheet

Written for Secondknock. General guidance, not a maker's manual.

## Before you open it [solar_lamp]
Stop if the cell is swollen, leaking, hot or smells of burning. Put it outside, away from anything that burns, and don't charge it. Take out screws, not glue seams, where there is a choice. Unplug the cell before you solder.

## Lamp runs for a short time [solar_lamp]
Charge the lamp fully, then measure the cell. A healthy single lithium cell rests near 4.1 V when full. Switch the lamp on and measure again after ten minutes. If the voltage falls quickly towards 3 V, the cell is worn. Replace it with the same chemistry, size and protection type.

## Lamp does not charge [solar_lamp]
Measure the panel in full sun with the lamp unplugged. Then measure at the pads inside the lamp with the panel plugged in. Voltage at the plug but not at the pads means the charging port or its solder joints. Voltage at the pads but no charge means the board or the cell.

## Lamp does not switch on [solar_lamp]
Measure the cell first. If it is above 3.3 V, bridge the switch contacts for a moment with tweezers. If the lamp lights, replace the switch. If it doesn't, look for a broken lead between the cell and the board.

## Lamp got wet [solar_lamp]
Take the cell out at once. Rinse mineral marks off the board with isopropyl alcohol and a soft brush, and let it dry fully. Drying alone leaves residue that keeps conducting. Check the case seal before closing.

## Lamp flickers or is dim [solar_lamp]
Flicker when moved points to a cracked joint or a loose lead. Steady dim light with a good cell points to the LED board or its driver.
