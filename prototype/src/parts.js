// The parts list. status: 'sketch' = as drawn, 'moved' = drawn but adjusted, 'added' = not in the sketch.
export const GROUPS = [
  { id: 'front', parts: ['front_shell'], name: 'Front shell', status: 'sketch', text: '35.0 mm wide, 1.6 mm walls. Scooped on both sides so the rim of the wheel is free for the thumb.' },
  { id: 'stick', parts: ['stick_cap', 'stick_module', 'stick_screws'], name: 'Thumbstick', jp: 'Joy-Con互換', status: 'sketch', text: 'Joy-Con replacement module, 17.0 × 18.4 × 5.0 mm with a 15 mm cap. Hangs on two screws from the front shell. Tilts 20° without touching anything.' },
  { id: 'dpad', parts: ['dpad'], name: 'D-pad cap', status: 'sketch', text: 'Four raised petals on one disc, 22.8 mm across. It rocks on a post in the middle.' },
  { id: 'wheel', parts: ['wheel'], name: 'Wheel', jp: 'ギア', status: 'sketch', text: '33.2 mm ring with a 48 tooth gear on its back. One tick mark on the face is one click, 36 per turn.' },
  { id: 'buttons', parts: ['btn_a', 'btn_b', 'btn_c', 'btn_d', 'btn_e'], name: 'Buttons A to E', status: 'sketch', text: '6.6 mm caps, each straight above its own switch. The switch is also the return spring.' },
  { id: 'home', parts: ['btn_home', 'light_pipe', 'led'], name: 'Small round button', status: 'added', text: 'The sketch has an unlabelled ring with a small tail here. I read it as a home button with a status light.' },
  { id: 'carrier', parts: ['carrier'], name: 'Wheel carrier', status: 'added', text: 'The wheel spins, so it cannot press switches itself. This ring stays still, holds the wheel and tilts with it. Three hooks clip it to the main board.' },
  { id: 'hub', parts: ['dpad_hub', 'pivot_post'], name: 'D-pad hub and post', status: 'added', text: 'Keeps the D-pad from falling out and gives it a point to rock on.' },
  { id: 'liner', parts: ['liner'], name: 'Silicone liner', jp: 'シリコンライナー', status: 'sketch', text: 'Soft membrane between D-pad and switches. Pushes the pad back up and keeps dust out. The hole in the middle is for the post.' },
  { id: 'encoder', parts: ['pinion', 'encoder'], name: 'Encoder and gear', jp: 'ロータリーエンコーダー', status: 'moved', text: 'Alps EC05E1220401, only 2.8 mm tall, with a 16 tooth gear. 16 against 48 teeth gives 3 encoder turns per wheel turn. Moved 11° around the wheel so the gear clears the side wall.' },
  { id: 'switches', match: /^(sw|stem)_(?!t\d)/, name: 'Switches', jp: 'ホイールSW, 十字SW', status: 'moved', text: 'Alps SKQG, 5.2 × 5.2 mm, 0.25 mm travel. The wheel switches sit 1.5 mm further in than drawn, otherwise two of them would hang off the board. Button F uses a side switch, Panasonic EVQ-P7.' },
  { id: 'main', parts: ['main_board', 'mcu'], name: 'Main board', jp: 'メインボード', status: 'moved', text: '1.6 mm thick, as drawn. Widened from 26.8 to 31 mm around the wheel to carry the left and right switches. The chip on the back is a placeholder.' },
  { id: 'lower', parts: ['lower_board', 'usb_c'], name: 'Lower board, USB-C', status: 'added', text: 'The sketch shows the port in the bottom view but nothing behind it. This board carries the port, the home switch and the accelerometer.' },
  { id: 'accel', parts: ['accelerometer'], name: '3-axis accelerometer', jp: '3軸加速度センサー', status: 'sketch', text: 'In the drawn position, on the back of the lower board. A 3 × 3 mm chip on a 13 mm wide board, the size of your violet square.' },
  { id: 'second', parts: ['second_board'], match: /^(sw|stem)_t\d/, name: '2nd board', jp: '2ndボード', status: 'sketch', text: 'Stands at right angles to the main board, along the diagonal you drew, with one switch for each shoulder button.' },
  { id: 't12', parts: ['t1', 't2'], name: 'Shoulder buttons T1, T2', jp: 'トップの4ボタンはタクタイルスイッチ', status: 'sketch', text: 'Wrapped around the big corner. Each one swings on a steel pin at its far end.' },
  { id: 't34', parts: ['t3', 't4'], name: 'Shoulder buttons T3, T4', status: 'sketch', text: 'The sloped rear pair. They share the hinge pins with T1 and T2 but press their own switches.' },
  { id: 'f', parts: ['btn_f'], name: 'Side button F', status: 'sketch', text: 'Wraps around the right edge, so you can reach it from the front and the back, as drawn. Hinged at its lower end.' },
  { id: 'battery', parts: ['battery', 'foam'], name: 'Battery', status: 'sketch', text: 'Your rectangle measures 26 × 53 mm, exactly a stock 800 mAh cell (LPHD5026053, 5.0 mm thick). The foam pad fills the rest.' },
  { id: 'trigger', parts: ['trigger', 'magnet', 'trigger_spring', 'pin_trigger', 'hall'], name: 'Analog trigger', jp: 'アナログトリガー', status: 'moved', text: 'Swings 16°. The sketch does not say how it is measured, so I used a magnet in the lever and a Hall sensor (TI DRV5055) on the main board.' },
  { id: 'rear', parts: ['rear_shell'], name: 'Rear shell', status: 'moved', text: 'The tapered grip is 2.5 mm wider per side at the back than drawn. Otherwise the 26 mm battery does not fit.' },
  { id: 'screws', anchor: [11.5, -59, 0], parts: ['case_screws', 'pin_t13', 'pin_t24'], name: 'Screws and pins', status: 'added', text: 'Four M2 × 8 screws from the back, two 1.5 mm steel pins for the shoulder buttons.' },
];

export const STATUS = { sketch: 'As drawn', moved: 'Adjusted', added: 'Not in the sketch' };

// drawn size or place against the model, all in mm at 4.4 px per mm
export const COMPARE = [
  ['Body width', 35.0, 35.0], ['Overall length', 128.2, 128.3], ['Front face to rear, lower part', 15.2, 15.2],
  ['Stick opening', 17.6, 17.6], ['Wheel, outside', 33.1, 33.2], ['Wheel, inside', 23.7, 23.6],
  ['A and B, distance', 25.2, 24.2], ['C and E, distance', 20.4, 20.2], ['Gear on the wheel, radius', 12.2, 12.0], ['Small gear, radius', 4.0, 4.0],
  ['Wheel switches, radius', 14.1, 12.6], ['Main board, width', 26.8, 31.0], ['Main board, length', 77.3, 77.3], ['Battery, width', 25.9, 26.0], ['Battery, length', 53.4, 53.0],
  ['Grip at the back, width', 20.5, 25.6],
];

export const SOURCES = [
  ['Alps Alpine EC05E encoder', 'https://www.mouser.com/datasheet/2/15/EC05E-1370804.pdf'],
  ['Alps SKQG tact switch', 'https://www.100y.com.tw/pdf_file/50-ALPS-SKQGSeries.pdf'],
  ['Joy-Con stick, measured dimensions', 'https://github.com/dekuNukem/Nintendo_Switch_Reverse_Engineering/issues/84'],
  ['LiPol LPHD5026053 battery', 'https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/196/LPHD5026053-800mAh-5C.pdf'],
  ['GCT USB4105 USB-C socket', 'https://gct.co/files/drawings/usb4105.pdf'],
  ['Panasonic EVQ-P7 side switch', 'https://industry.panasonic.com/global/en/products/control/switch/light-touch/number/evqp7a01p'],
  ['TI DRV5055 Hall sensor', 'https://www.ti.com/product/DRV5055'],
];
